// Pixel players, drawn as text. Each letter is a color in the team's palette.
// K outline, H helmet, W stripe and socks, S skin, G facemask, J jersey, P pants.

export type Facing = "down" | "up" | "left" | "right"
export type Palette = Record<"K" | "H" | "W" | "S" | "G" | "J" | "P", string>

export const SPRITE = { width: 12, height: 16 }

const FRONT = [
  "...KKKKKK...",
  "..KHHWWHHK..",
  ".KHHHWWHHHK.",
  ".KHHHWWHHHK.",
  ".KHSSSSSSHK.",
  ".KHSKSSKSHK.",
  ".KGGGGGGGGK.",
  "..KGKGGKGK..",
  ".KJJJJJJJJK.",
  "KJJJWWWJJJJK",
  "KSKJJJWJJKSK",
  "KSKJJJWJJKSK",
]
const BACK = [
  "...KKKKKK...",
  "..KHHWWHHK..",
  ".KHHHWWHHHK.",
  ".KHHHWWHHHK.",
  ".KHHHWWHHHK.",
  ".KHHHWWHHHK.",
  ".KHHHHHHHHK.",
  "..KKKKKKKK..",
  ".KJJJJJJJJK.",
  "KJJWWWJWJJJK",
  "KSKJJWJWJKSK",
  "KSKJJWJWJKSK",
]
const SIDE = [
  "...KKKKKK...",
  "..KWWWWWHK..",
  ".KHHHHHHHHK.",
  ".KHHHHHHHHK.",
  ".KHHHHSSSSK.",
  ".KHHHHSSKSG.",
  ".KHHHHSGGGG.",
  "..KKKKKKGG..",
  "..KJJJJJJK..",
  "..KJJKSJJK..",
  "..KJJKSJJK..",
  "..KJJKSSKK..",
]
// Arms out, for linemen locked up with each other. These replace the four rows below the helmet.
const PUSH = {
  down: [".KJJJJJJJJK.", "KJJSSJJSSJJK", "KJKSSJJSSKJK", ".KKKKJJKKKK."],
  up: ["KJJJJJJJJJJK", "KSJWWWJWJJSK", "KKJJWJWJJJKK", ".KJJWJWJJJK."],
}
const LEGS = {
  front: [
    [".KKPPPPPPKK.", "..KPPKKPPK..", "..KWWKKWWK..", "..KKK..KKK.."],
    [".KKPPPPPPKK.", "..KPPKKWWK..", "..KWWK.KKK..", "..KKK......."],
    [".KKPPPPPPKK.", "..KWWKKPPK..", "..KKK.KWWK..", ".......KKK.."],
  ],
  side: [
    ["..KPPPPPPK..", "...KPPPPK...", "...KWWWWK...", "...KKKKKK..."],
    ["..KPPPPPPK..", ".KPPKKPPPK..", ".KWWK.KWWK..", ".KKK...KKK.."],
    ["..KPPPPPPK..", "...KPPPPK...", "...KWWKKK...", "...KKKK....."],
  ],
}

/** The same frames with the arms out. */
export const pushRows = (facing: "up" | "down", frame: 0 | 1 | 2) =>
  spriteRows(facing, frame).map((row, y) => PUSH[facing][y - 8] ?? row)

/** The rows of one frame. Frame 0 is standing, 1 and 2 are running. "left" is drawn as a flipped "right". */
export function spriteRows(facing: Facing, frame: 0 | 1 | 2) {
  if (facing === "down") return [...FRONT, ...LEGS.front[frame]]
  if (facing === "up") return [...BACK, ...LEGS.front[frame]]
  const rows = [...SIDE, ...LEGS.side[frame]]
  return facing === "right" ? rows : rows.map((row) => [...row].reverse().join(""))
}

const base = { K: "#0d1020", S: "#a9683f", G: "#c9ced8", W: "#f4f4f4" }
export const TEAMS: Record<"comets" | "foxes" | "coach", Palette> = {
  comets: { ...base, H: "#00c9ae", J: "#12657f", P: "#e8ecef" },
  foxes: { ...base, H: "#e0245e", J: "#8a1846", P: "#f0c9d6" },
  coach: { ...base, H: "#e9a825", J: "#d9dde6", P: "#4a4f63", W: "#3d4256", G: "#a9683f" },
}

export type Sheet = Record<Facing | "pushUp" | "pushDown", HTMLCanvasElement[]>

/** The same color, lighter above 0 and darker below. */
function shade(hex: string, amount: number) {
  const to = amount > 0 ? 255 : 0
  const n = parseInt(hex.slice(1), 16)
  const parts = [n >> 16, (n >> 8) & 255, n & 255].map((part) => Math.round(part + (to - part) * Math.abs(amount)))
  return `rgb(${parts.join()})`
}

/** Light from the upper left: a shine on the helmet, and shadow down the right side, under the helmet and at the belt. */
function lightOn(x: number, y: number) {
  if (y >= 1.5 && y < 2.5 && x >= 3 && x < 4.5) return 0.6
  if (y >= 1 && y < 4 && x >= 2.5 && x < 5) return 0.24
  if (x >= 9) return -0.34
  if (x >= 7.5) return -0.18
  if ((y >= 6.5 && y < 7) || (y >= 8 && y < 8.5) || (y >= 12 && y < 12.5)) return -0.24
  if (y >= 11 && y < 12) return -0.1
  return x < 3 ? 0.14 : 0
}

/**
 * The same picture at twice the size, with corners rounded where two edges of one color meet (the Scale2x rule).
 */
export function refine(rows: string[]): string[] {
  const at = (x: number, y: number) => rows[y]?.[x] ?? "."
  return rows.flatMap((row, y) => {
    let top = ""
    let bottom = ""
    ;[...row].forEach((middle, x) => {
      const [up, right, left, down] = [at(x, y - 1), at(x + 1, y), at(x - 1, y), at(x, y + 1)]
      const plain = up === down || left === right
      top += (!plain && left === up ? up : middle) + (!plain && up === right ? right : middle)
      bottom += (!plain && left === down ? left : middle) + (!plain && down === right ? right : middle)
    })
    return [top, bottom]
  })
}

/** detailed is for players seen up close: twice the pixels, with light and shadow. */
export function makeSheet(palette: Palette, detailed = false): Sheet {
  const size = detailed ? 2 : 1
  const draw = (rows: (frame: 0 | 1 | 2) => string[]) =>
    ([0, 1, 2] as const).map((frame) => {
      const canvas = document.createElement("canvas")
      canvas.width = SPRITE.width * size
      canvas.height = SPRITE.height * size
      const ctx = canvas.getContext("2d")!
      const picture = detailed ? refine(rows(frame)) : rows(frame)
      picture.forEach((row, y) =>
        [...row].forEach((letter, x) => {
          if (letter === ".") return
          const color = palette[letter as keyof Palette]
          ctx.fillStyle = letter === "K" ? color : shade(color, lightOn(x / size, y / size))
          ctx.fillRect(x, y, 1, 1)
        }),
      )
      return canvas
    })
  const face = (facing: Facing) => draw((frame) => spriteRows(facing, frame))
  return {
    down: face("down"),
    up: face("up"),
    left: face("left"),
    right: face("right"),
    pushUp: draw((frame) => pushRows("up", frame)),
    pushDown: draw((frame) => pushRows("down", frame)),
  }
}

/** Which running frame to show after t seconds. */
export const runFrame = (t: number): 1 | 2 => (Math.floor(t * 8) % 2 ? 1 : 2)

/** Steps a second at this speed in yards a second, so feet match the ground they cover. */
export const stepsAt = (speed: number) => (speed < 0.8 ? 0 : Math.max(5, Math.min(15, speed / 0.45)))

/** A bouncy arcade stride: step, hop, step, hop. steps is how many they've taken, and lift is in yards. */
export function stride(steps: number): { frame: 0 | 1 | 2; lift: number } {
  return { frame: ([1, 0, 2, 0] as const)[Math.floor(steps) % 4], lift: 0.12 * Math.sin(((steps - 0.5) * Math.PI) / 2) ** 2 }
}
