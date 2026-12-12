/** Line diff for the history drawer: common head and tail trimmed, LCS on the middle. */
export type DiffRow = [kind: " " | "+" | "-", line: string];

export function lineDiff(aText: string, bText: string): DiffRow[] {
  const a = aText.split("\n");
  const b = bText.split("\n");
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  let e = 0;
  while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  const A = a.slice(s, a.length - e);
  const B = b.slice(s, b.length - e);
  const head: DiffRow[] = a.slice(0, s).map((x) => [" ", x]);
  const tail: DiffRow[] = a.slice(a.length - e).map((x) => [" ", x]);
  if (A.length * B.length > 400000) return [...head, ...A.map((x): DiffRow => ["-", x]), ...B.map((x): DiffRow => ["+", x]), ...tail];
  const L = Array.from({ length: A.length + 1 }, () => new Uint16Array(B.length + 1));
  for (let i = A.length - 1; i >= 0; i--) for (let j = B.length - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const rows: DiffRow[] = [];
  let i = 0;
  let j = 0;
  while (i < A.length || j < B.length) {
    if (i < A.length && j < B.length && A[i] === B[j]) {
      rows.push([" ", A[i]]);
      i++;
      j++;
    } else if (j < B.length && (i >= A.length || L[i][j + 1] >= L[i + 1][j])) {
      rows.push(["+", B[j]]);
      j++;
    } else {
      rows.push(["-", A[i]]);
      i++;
    }
  }
  return [...head, ...rows, ...tail];
}
