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

export type Sheet = Record<Facing, HTMLCanvasElement[]>

export function makeSheet(palette: Palette): Sheet {
  const draw = (facing: Facing) =>
    ([0, 1, 2] as const).map((frame) => {
      const canvas = document.createElement("canvas")
      canvas.width = SPRITE.width
      canvas.height = SPRITE.height
      const ctx = canvas.getContext("2d")!
      spriteRows(facing, frame).forEach((row, y) =>
        [...row].forEach((letter, x) => {
          if (letter === ".") return
          ctx.fillStyle = palette[letter as keyof Palette]
          ctx.fillRect(x, y, 1, 1)
        }),
      )
      return canvas
    })
  return { down: draw("down"), up: draw("up"), left: draw("left"), right: draw("right") }
}

/** Which running frame to show after t seconds. */
export const runFrame = (t: number): 1 | 2 => (Math.floor(t * 8) % 2 ? 1 : 2)
