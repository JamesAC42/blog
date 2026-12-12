// Generated once from the approved mockup, then maintained by hand.
// Every string the public site prints is listed here, grouped by where it appears.
// `def` is the built-in value used while a field is empty: only the name and short
// interface labels have one. Sentences have no default, and a section whose content
// is empty does not render. Sample values live in prisma/seed (local development only).

export type CopyField = {
  /** key in the copy document */
  k: string;
  /** label in the admin */
  l: string;
  /** built-in value while the field is empty ("" = none) */
  def: string;
  /** hint shown in the empty input */
  ph?: string;
  max?: number;
  /** textarea rows */
  ta?: number;
  /** large input (hero sentence) */
  big?: number;
  /** markdown textarea */
  md?: number;
  help?: string;
};
export type CopyToggle = { k: string; l: string; ex: string };
export type CopyItem =
  | CopyField
  | { row: number; f: CopyField[] }
  | { togs: CopyToggle[]; l: string }
  | { links: 1 };
export type CopyGroup = {
  id: string;
  /** two-character code shown beside the group (section number or tab/hd/ft/ui) */
  code: string;
  t: string;
  note: string;
  /** "post" when the fields appear on post pages and lists instead of the home page */
  sheet?: string;
  f: CopyItem[];
};

export const COPY_GROUPS: CopyGroup[] = [
  {
    "id": "meta",
    "code": "tab",
    "t": "search and sharing",
    "note": "browser tab, search results, link previews",
    "f": [
      {
        "k": "title",
        "l": "site title",
        "ph": "your name",
        "max": 60,
        "def": ""
      },
      {
        "k": "desc",
        "l": "description",
        "ph": "one or two sentences for search results",
        "max": 160,
        "ta": 2,
        "def": ""
      }
    ]
  },
  {
    "id": "header",
    "code": "hd",
    "t": "header",
    "note": "top of every page",
    "f": [
      {
        "k": "name",
        "l": "name",
        "ph": "your name",
        "max": 40,
        "def": "James Crovo"
      },
      {
        "k": "name_ko",
        "l": "name on hover",
        "ph": "민혁",
        "max": 12,
        "help": "typed out like an IME when someone hovers the name",
        "def": "민혁"
      },
      {
        "row": 3,
        "f": [
          {
            "k": "nav_work",
            "l": "nav 1",
            "ph": "work",
            "max": 14,
            "def": "work"
          },
          {
            "k": "nav_writing",
            "l": "nav 2",
            "ph": "writing",
            "max": 14,
            "def": "writing"
          },
          {
            "k": "nav_about",
            "l": "nav 3",
            "ph": "about",
            "max": 14,
            "def": "about"
          }
        ]
      }
    ]
  },
  {
    "id": "hero",
    "code": "00",
    "t": "hero",
    "note": "first thing on the home page",
    "f": [
      {
        "k": "hero",
        "l": "intro sentence",
        "ph": "one or two sentences about what you do",
        "max": 140,
        "ta": 2,
        "big": 1,
        "def": ""
      },
      {
        "togs": [
          {
            "k": "st_projects",
            "l": "live projects",
            "ex": "05 projects live"
          },
          {
            "k": "st_posts",
            "l": "post count",
            "ex": "12 posts"
          },
          {
            "k": "st_commits",
            "l": "commits",
            "ex": "1,075 commits in 12 months"
          }
        ],
        "l": "stats under it, filled in automatically"
      }
    ]
  },
  {
    "id": "s1",
    "code": "01",
    "t": "now",
    "note": "current projects",
    "f": [
      {
        "row": 2,
        "f": [
          {
            "k": "s1_t",
            "l": "title",
            "ph": "now",
            "max": 20,
            "def": "now"
          },
          {
            "k": "s1_s",
            "l": "sub-label",
            "ph": "what I'm working on",
            "max": 40,
            "def": ""
          }
        ]
      }
    ]
  },
  {
    "id": "s2",
    "code": "02",
    "t": "activity",
    "note": "commit heatmap",
    "f": [
      {
        "row": 2,
        "f": [
          {
            "k": "s2_t",
            "l": "title",
            "ph": "activity",
            "max": 20,
            "def": "activity"
          },
          {
            "k": "s2_s",
            "l": "sub-label",
            "ph": "commits, last 12 months",
            "max": 40,
            "def": "commits, last 12 months"
          }
        ]
      },
      {
        "k": "s2_note",
        "l": "note under the heatmap",
        "ph": "where the numbers come from",
        "max": 60,
        "def": ""
      }
    ]
  },
  {
    "id": "s3",
    "code": "03",
    "t": "before",
    "note": "older projects",
    "f": [
      {
        "row": 2,
        "f": [
          {
            "k": "s3_t",
            "l": "title",
            "ph": "before",
            "max": 20,
            "def": "before"
          },
          {
            "k": "s3_s",
            "l": "sub-label",
            "ph": "things I've made",
            "max": 40,
            "def": ""
          }
        ]
      },
      {
        "k": "earlier",
        "l": "earlier line",
        "ph": "Earlier: smaller things that don't need a row",
        "max": 200,
        "ta": 2,
        "def": ""
      }
    ]
  },
  {
    "id": "s4",
    "code": "04",
    "t": "writing",
    "note": "post list",
    "f": [
      {
        "row": 2,
        "f": [
          {
            "k": "s4_t",
            "l": "title",
            "ph": "writing",
            "max": 20,
            "def": "writing"
          },
          {
            "k": "s4_s",
            "l": "sub-label",
            "ph": "posts",
            "max": 40,
            "def": ""
          }
        ]
      }
    ]
  },
  {
    "id": "s5",
    "code": "05",
    "t": "about",
    "note": "about text and links",
    "f": [
      {
        "k": "s5_t",
        "l": "title",
        "ph": "about",
        "max": 20,
        "def": "about"
      },
      {
        "k": "about",
        "l": "about text",
        "ph": "A few paragraphs. Markdown works: **bold**, _italic_, [links](https://…).\n\nLeave a blank line between paragraphs.",
        "md": 1,
        "help": "markdown · blank line between paragraphs",
        "def": ""
      },
      {
        "k": "miku",
        "l": "ascii art caption",
        "ph": "caption under the drawing",
        "max": 40,
        "def": "39"
      },
      {
        "links": 1
      }
    ]
  },
  {
    "id": "wx",
    "code": "06",
    "t": "watching",
    "note": "anilist list",
    "f": [
      {
        "row": 2,
        "f": [
          {
            "k": "wx_t",
            "l": "title",
            "ph": "watching",
            "max": 20,
            "def": "watching"
          },
          {
            "k": "wx_s",
            "l": "sub-label",
            "ph": "anime, from anilist",
            "max": 40,
            "def": "anime, from anilist"
          }
        ]
      },
      {
        "row": 3,
        "f": [
          {
            "k": "wx_done",
            "l": "finished",
            "ph": "finished",
            "max": 16,
            "def": "finished"
          },
          {
            "k": "wx_prog",
            "l": "in progress",
            "ph": "in progress",
            "max": 16,
            "def": "in progress"
          },
          {
            "k": "wx_plan",
            "l": "planned",
            "ph": "planned",
            "max": 16,
            "def": "planned"
          }
        ]
      },
      {
        "row": 3,
        "f": [
          {
            "k": "wx_fav",
            "l": "favourite",
            "ph": "favourite",
            "max": 16,
            "def": "favourite"
          },
          {
            "k": "wx_score",
            "l": "score",
            "ph": "score",
            "max": 16,
            "def": "score"
          },
          {
            "k": "wx_mean",
            "l": "mean",
            "ph": "mean",
            "max": 16,
            "def": "mean"
          }
        ]
      },
      {
        "row": 2,
        "f": [
          {
            "k": "wx_days",
            "l": "days watched",
            "ph": "days watched",
            "max": 20,
            "def": "days watched"
          },
          {
            "k": "wx_eps",
            "l": "episodes",
            "ph": "episodes",
            "max": 20,
            "def": "episodes"
          }
        ]
      },
      {
        "row": 3,
        "f": [
          {
            "k": "wx_h_genres",
            "l": "list heading 1",
            "ph": "genres",
            "max": 20,
            "def": "genres"
          },
          {
            "k": "wx_h_favs",
            "l": "list heading 2",
            "ph": "favourites",
            "max": 20,
            "def": "favourites"
          },
          {
            "k": "wx_h_upd",
            "l": "list heading 3",
            "ph": "last updates",
            "max": 20,
            "def": "last updates"
          }
        ]
      },
      {
        "row": 3,
        "f": [
          {
            "k": "wx_cap",
            "l": "caption",
            "ph": "from anilist",
            "max": 24,
            "def": "from anilist"
          },
          {
            "k": "wx_upd",
            "l": "updated line",
            "ph": "list last updated",
            "max": 24,
            "def": "list last updated"
          },
          {
            "k": "wx_open",
            "l": "list link",
            "ph": "open list",
            "max": 16,
            "def": "open list"
          }
        ]
      }
    ]
  },
  {
    "id": "s6",
    "code": "07",
    "t": "telemetry",
    "note": "umami stats",
    "f": [
      {
        "row": 2,
        "f": [
          {
            "k": "s6_t",
            "l": "title",
            "ph": "telemetry",
            "max": 20,
            "def": "telemetry"
          },
          {
            "k": "s6_s",
            "l": "sub-label",
            "ph": "who has been here",
            "max": 40,
            "def": ""
          }
        ]
      },
      {
        "k": "s6_note",
        "l": "footnote",
        "ph": "how to read the numbers",
        "max": 80,
        "def": ""
      }
    ]
  },
  {
    "id": "footer",
    "code": "ft",
    "t": "footer",
    "note": "bottom of every page",
    "f": [
      {
        "k": "foot",
        "l": "footer line",
        "ph": "2026 your name",
        "max": 60,
        "def": ""
      },
      {
        "row": 2,
        "f": [
          {
            "k": "badge",
            "l": "badge name",
            "ph": "your name",
            "max": 24,
            "help": "printed on the spec label",
            "def": ""
          },
          {
            "k": "keys",
            "l": "keyboard hint",
            "ph": "j / k move · enter open",
            "max": 48,
            "def": "j / k move · enter open · t theme"
          }
        ]
      }
    ]
  },
  {
    "id": "ui",
    "code": "ui",
    "t": "interface labels",
    "note": "post pages and lists",
    "sheet": "post",
    "f": [
      {
        "row": 2,
        "f": [
          {
            "k": "ui_back",
            "l": "back link",
            "ph": "← writing",
            "max": 20,
            "def": "← writing"
          },
          {
            "k": "ui_all",
            "l": "all posts link",
            "ph": "all posts →",
            "max": 20,
            "def": "all posts →"
          }
        ]
      },
      {
        "row": 2,
        "f": [
          {
            "k": "ui_older",
            "l": "older",
            "ph": "older",
            "max": 12,
            "def": "older"
          },
          {
            "k": "ui_newer",
            "l": "newer",
            "ph": "newer",
            "max": 12,
            "def": "newer"
          }
        ]
      }
    ]
  }
];

export const COPY_TOGGLES: string[] = ["st_projects","st_posts","st_commits"];

/** key -> field, flattened */
export const COPY_FIELDS: Record<string, CopyField> = {};
for (const g of COPY_GROUPS) {
  for (const item of g.f) {
    if ("row" in item) for (const f of item.f) COPY_FIELDS[f.k] = f;
    else if ("k" in item) COPY_FIELDS[item.k] = item;
  }
}
