Every merge to main on Hanbok ends with a GitHub Actions runner logging in to the production server over SSH. The private key for that lives in a repository secret, which makes it the one credential for the server that sits somewhere I don't control. When I rebuilt the server this fall,^[The old server was compromised in October 2026 through a vulnerability in a web framework one of its sites ran on. Starting over was faster than trusting anything left on it, and it is why every key on the new server got a narrower job.] I wanted that key to be boring. If someone stole it, the worst they should be able to do is deploy a commit I had already built, or go back to the one before.

## The server only pulls

All the building happens in CI. The workflow builds two images, the Express API and the Next.js app, and pushes both to GitHub's container registry tagged with the full commit SHA. Nothing is compiled or `npm install`ed on the server. Its whole job is to pull a tag that already exists and start it with Docker Compose, so the deploy step needs exactly one ability: change which tag is running.

<!-- fig. 1, the deploy flow diagram, is a custom SVG figure in the published post (see "custom figure" in the guide) -->

In order, a deploy is:

1. The runner builds both images and pushes them as `ghcr.io/…:<sha>`.
2. A second job opens an SSH connection and asks for `deploy <sha>`. That is the whole request.
3. On the server, `sshd` ignores the request as a command and runs the entry script instead, which:
   - checks that the argument is a 40-character SHA,
   - runs `docker compose pull` and `up -d` with that tag,
   - waits for both services to answer.
4. If they answer, it writes the SHA to `.tag`. If not, it starts the previous tag again and exits non-zero.

### The workflow

The build job has `packages: write` and nothing else. The deploy job runs in a GitHub *environment*, so the key is only handed to runs on `main`, and the host key is pinned[^pin] rather than learned on first contact.

```yaml title=".github/workflows/deploy.yml" {32-34}
name: deploy
on:
  push:
    branches: [main]

jobs:
  build:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      packages: write
    steps:
      - uses: actions/checkout@v4
      - uses: docker/login-action@v3
        with:
          registry: ghcr.io
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}
      - run: docker compose -f compose.build.yml build
      - run: docker compose -f compose.build.yml push
    env:
      HANBOK_TAG: ${{ github.sha }}

  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment: production
    steps:
      - name: deploy over ssh
        run: |
          mkdir -p ~/.ssh && install -m 600 /dev/null ~/.ssh/deploy
          echo "${{ secrets.DEPLOY_KEY }}" > ~/.ssh/deploy
          echo "${{ vars.DEPLOY_HOST_KEY }}" > ~/.ssh/known_hosts
          ssh -i ~/.ssh/deploy deploy@hanbok.example "deploy $GITHUB_SHA"
```

### What it replaced

Before the rebuild, the runner logged in as root and did everything on the server: ~~pull the repository, install dependencies, build, restart~~. A failed build left the site half-updated, and the key could do anything root could. The change in the workflow is one line:

```diff title="deploy.yml"
       - name: deploy over ssh
         run: |
-          ssh root@hanbok.example "cd /srv/hanbok && git pull && npm ci && npm run build && pm2 restart all"
+          ssh -i ~/.ssh/deploy deploy@hanbok.example "deploy $GITHUB_SHA"
```

## Pinning the key

OpenSSH lets a line in `authorized_keys` carry options. `command=` runs a fixed program no matter what the client asked for, and hands it the original request in `SSH_ORIGINAL_COMMAND`. `restrict` turns off everything else a key can usually do:

- port forwarding, so the key can't reach the database through the server,
- agent and X11 forwarding,
- terminal allocation, so there is no interactive shell to land in,
- running `~/.ssh/rc` at login.

```text title="/home/deploy/.ssh/authorized_keys"
command="/home/deploy/deploy-entry.sh",restrict ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIEXAMPLEonlyEXAMPLEonlyEXAMPLEonlyEXAMPLEonlyEX github-actions-deploy
```

> [!NOTE]
> I use `restrict` instead of listing `no-pty`, `no-port-forwarding` and the rest, because it also covers restrictions OpenSSH adds in later versions. Anything the key needs back has to be turned on again by name.

Put together, this is what the key gets for each kind of request:

| request | what happens | exit | seconds |
| --- | --- | ---: | ---: |
| `deploy <40-hex sha>` | pull, start, health check | 0 | 21.4 |
| `rollback` | previous tag, health check | 0 | 14.0 |
| `deploy 3c1e9a7` | usage line | 2 | 0.3 |
| `deploy <sha> extra` | usage line | 2 | 0.3 |
| no command (login) | no terminal, usage line | 2 | 0.3 |
| `ssh -L 5432:…` | forward refused by `sshd` | n/a | n/a |

### The entry script

The deploy user has no password and no sudo, and this is the only key it accepts. So the entry script is the whole interface, and it understands two words. The highlighted lines are the ones that matter:

```bash title="deploy-entry.sh, excerpt" {9,13-15} showLineNumbers
#!/usr/bin/env bash
set -euo pipefail
read -r action sha extra <<< "${SSH_ORIGINAL_COMMAND:-}"
cd /srv/hanbok

case "$action" in
  deploy)
    # one argument, and it has to look like a full commit SHA
    [[ "$sha" =~ ^[0-9a-f]{40}$ && -z "$extra" ]] || usage
    prev="$(cat .tag)"
    HANBOK_TAG="$sha" docker compose pull -q
    HANBOK_TAG="$sha" docker compose up -d
    if healthy; then
      echo "$prev" > .tag-prev; echo "$sha" > .tag
      echo "deployed $sha"
    else
      HANBOK_TAG="$prev" docker compose up -d  # put the old images back
      echo "rolled back to $prev" >&2; exit 1
    fi ;;
  rollback)
    prev="$(cat .tag-prev)"
    HANBOK_TAG="$prev" docker compose up -d
    healthy || exit 1
    cp .tag .tag-prev; echo "$prev" > .tag ;;
  *) usage ;;
esac
```

Anything else falls through to `usage`: a short SHA, a second argument, a semicolon. The pattern means the SHA can't be a path or a flag, and it only ever reaches Docker as an image tag. If it names a commit CI never built, the pull fails and nothing changes.

<details>
<summary>full script · deploy-entry.sh · 50 lines</summary>

```bash title="deploy-entry.sh"
#!/usr/bin/env bash
# The only program the deploy key can run. sshd starts it through the
# command= option in authorized_keys and puts the client's request in
# SSH_ORIGINAL_COMMAND. It understands "deploy <sha>" and "rollback".
set -euo pipefail
read -r action sha extra <<< "${SSH_ORIGINAL_COMMAND:-}"
cd /srv/hanbok

usage() {
  echo "usage: deploy <sha> | rollback" >&2
  exit 2
}

# polls the API and the app every 2s, for up to 60s
healthy() {
  local i api app
  for i in $(seq 30); do
    sleep 2
    api=0; app=0
    curl -fsS -o /dev/null http://127.0.0.1:4000/health && api=1
    curl -fsS -o /dev/null http://127.0.0.1:3000/ && app=1
    if (( api && app )); then
      echo "healthy after $((i * 2))s"
      return 0
    fi
  done
  echo "not healthy after 60s (api=$api app=$app)" >&2
  return 1
}

case "$action" in
  deploy)
    [[ "$sha" =~ ^[0-9a-f]{40}$ && -z "$extra" ]] || usage
    prev="$(cat .tag)"
    HANBOK_TAG="$sha" docker compose pull -q
    HANBOK_TAG="$sha" docker compose up -d
    if healthy; then
      echo "$prev" > .tag-prev; echo "$sha" > .tag
      echo "deployed $sha"
    else
      HANBOK_TAG="$prev" docker compose up -d
      echo "rolled back to $prev" >&2; exit 1
    fi ;;
  rollback)
    prev="$(cat .tag-prev)"
    HANBOK_TAG="$prev" docker compose up -d
    healthy || exit 1
    cp .tag .tag-prev; echo "$prev" > .tag ;;
  *) usage ;;
esac
```

</details>

> [!WARNING]
> The deploy user is in the `docker` group, which is as good as root on that machine. The forced command is the only thing standing between the key and that, so the entry script must never pass its input to Docker as anything but an image tag.

### Trying to misuse it

I installed a throwaway key with the same options and tried the obvious things from my laptop. To get out of a stuck session, press <kbd>Enter</kbd>, then <kbd>~</kbd> <kbd>.</kbd>.

```console title="laptop, throwaway key"
$ ssh deploy@hanbok.example "deploy $(git rev-parse HEAD)"
healthy after 18s
deployed 3c1e9a7f0b2d4e6a8c9f1b3d5e7a9c0b2d4f6e81
$ ssh deploy@hanbok.example "deploy 3c1e9a7"
! usage: deploy <sha> | rollback
$ echo $?
2
$ ssh deploy@hanbok.example
PTY allocation request failed on channel 0
! usage: deploy <sha> | rollback
$ ssh deploy@hanbok.example "cat /etc/shadow"
! usage: deploy <sha> | rollback
```

> [!QUOTE]
> If someone stole the key, the worst they could do is deploy a commit I had already built.

The server's provisioning also runs a small check, so a key added by hand later can't quietly skip the options:

```python title="check_keys.py"
#!/usr/bin/env python3
"""Fail if any key for the deploy user can do more than run the entry script."""
import sys
from pathlib import Path

ENTRY = 'command="/home/deploy/deploy-entry.sh"'
lines = Path("/home/deploy/.ssh/authorized_keys").read_text().splitlines()

bad = []
for n, line in enumerate(lines, start=1):
    line = line.strip()
    if not line or line.startswith("#"):
        continue
    # good enough here: none of my options contain a comma or a space
    options = line.split(" ", 1)[0].split(",")
    if ENTRY not in options or "restrict" not in options:
        bad.append(n)

if bad:
    print(f"unrestricted keys on lines {bad}", file=sys.stderr)
    sys.exit(1)
```

## Checking its own pulse

`healthy` polls the API's health endpoint and the app's front page every two seconds. If both haven't answered within 60 seconds,[^sixty] the script starts the previous tag again and exits with an error, so the workflow run turns red and I hear about it. ==The new SHA is only written down after the check passes==, so `rollback` always points at something that was known to work.

<!-- fig. 2, the health check dot timeline, is a custom HTML figure in the published post -->

> [!RESULT]
> Since the rebuild the workflow has deployed **41** times. The check rolled back twice, both times because the app container exited on a missing environment variable, and the site stayed up through both.

![Hanbok breaking down a Korean sentence: each word is colored and romanized, and the selected verb shows its meaning, role and conjugation steps.](/media/seed/hanbok.webp "what a green deploy looks like from the outside: the sentence breakdown, served by the images from the last tag that passed.")

> A note I left in the repository README: if a deploy goes red, read the app logs before re-running it. The rollback has already put the old version back, so there is no hurry.

### What is still open

The key does what I wanted. A few things around it don't yet:

- [x] forced command and `restrict` on the deploy key
- [x] health check with automatic rollback
- [ ] rotate the key on a schedule instead of when I remember
- [ ] keep the last three tags, not two, so `rollback` can go further back

More on the rest of the rebuild is in [Rebuilding everything after the server got hacked](/writing/rebuilding-after-the-hack), and the `authorized_keys` options are listed under AUTHORIZED_KEYS FILE FORMAT in the [sshd manual](https://man.openbsd.org/sshd.8).

---

## Appendix: the rest of the kit

Elements that didn't fit the story above, so I can see how they look. One line of label each.

<p class="ax-label mono">math, inline and display (KaTeX)</p>

A classifier that outputs $p_\theta(y \mid x)$ is trained by minimising the average negative log-likelihood over the data:

$$
\mathcal{L}(\theta) = -\frac{1}{N}\sum_{i=1}^{N} \log p_\theta(y_i \mid x_i)
$$

<p class="ax-label mono">definition list</p>

`command=`
: Run this program for every session with this key, whatever the client asked for.

`restrict`
: Turn off forwarding, terminals and `~/.ssh/rc` for this key.

`SSH_ORIGINAL_COMMAND`
: The command the client sent, handed to the forced program as an environment variable.

<p class="ax-label mono">puzzle grid with highlighted cells</p>

```grid title="day 16, sample, 12 steps"
#########
#SOO#OOO#
#.#O#O#O#
#.#OOO#E#
#########
```

<p class="ax-label mono">table with numbers</p>

| day | puzzle | part 1 | part 2 | ms |
| ---: | --- | ---: | ---: | ---: |
| 1 | dial rotations | 1,092 | 6,616 | 0.4 |
| 2 | repeated ids | 31,839,939,622 | 41,662,374,059 | 12.8 |
| 3 | battery banks | 17,193 | 171,297,349,921,310 | 1.1 |
| 4 | paper rolls | 1,349 | 8,277 | 38.5 |

<p class="ax-label mono">nested blockquote</p>

> From my notes on day 2:
>
> > Part 2 is part 1 with every repeat length, not just halves. Don't rewrite it.
>
> I rewrote it.

[^pin]: The host key comes from a repository variable instead of `ssh-keyscan` at run time. With a pinned `known_hosts`, the runner refuses to talk to a server that answers with a different key.
[^sixty]: Sixty seconds is generous for the API, which answers in about two. The Next.js app is the slow one on a cold start.

*[CI]: continuous integration
