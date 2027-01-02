import CallArt from "./play-art"
import { callName, callType, type PlayCall } from "@/lib/game/play-menu"

const COLORS = { run: "text-[#ffd166]", short: "text-[#7fe9da]", medium: "text-[#7fb8ff]", deep: "text-[#ff9ad5]" }

/** Three plays to choose from before lining up. aimed is the one Space picks. */
export default function PlayPicker({ calls, aimed, onAim, onPick }: { calls: PlayCall[]; aimed: number; onAim: (i: number) => void; onPick: (i: number) => void }) {
  return (
    <div className="absolute inset-x-0 bottom-16 mx-auto big:[zoom:1.6] w-[min(96%,44rem)] text-center sm:bottom-[14%] [@media(max-height:480px)]:bottom-14 [@media(max-height:480px)]:w-[min(75%,32rem)]">
      <p className="pixel-shout mb-3 text-sm text-white sm:text-lg [@media(max-height:480px)]:mb-1 [@media(max-height:480px)]:text-xs [@media(max-height:380px)]:hidden">PICK A PLAY</p>
      <div role="group" aria-label="Plays" className="grid grid-cols-3 gap-2 sm:gap-4">
        {calls.map((call, i) => (
          <button
            key={i}
            type="button"
            aria-label={`${callName(call)}, ${callType(call)}${call.kind === "pass" ? " pass" : ""}`}
            onPointerEnter={() => onAim(i)}
            onFocus={() => onAim(i)}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => onPick(i)}
            className={`flex flex-col border-4 bg-[#0b2b38] text-[9px] leading-relaxed text-white sm:text-xs ${aimed === i ? "border-[#ffd21f] pointer-coarse:border-[#0d1020]" : "border-[#0d1020]"}`}
          >
            <span className="relative block aspect-[55/27] w-full bg-[#1f5f2b] [&>svg]:absolute [&>svg]:inset-0 [&>svg]:h-full">
              <CallArt call={call} />
            </span>
            <span className="flex w-full flex-1 flex-col justify-between px-1 py-2 [@media(max-height:480px)]:py-1">
              <span>{callName(call)}</span>
              <span className={`uppercase ${COLORS[callType(call)]}`}>
                {callType(call)}
                <span className="text-white pointer-coarse:hidden"> ({i + 1})</span>
              </span>
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}
