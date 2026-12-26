import Image from "next/image"
import Link from "next/link"
import { pixelFont } from "@/lib/fonts"

/** The way into the game from the home page. */
export default function PlayBanner() {
  return (
    <Link
      href="/play"
      className={`${pixelFont.className} group relative mx-auto mt-8 block max-w-3xl overflow-hidden border-4 border-[#0d1020] bg-[#0b2b38] text-white outline-none ring-4 ring-[#00c9ae] transition hover:ring-[#ffd166] focus-visible:ring-[#ffd166]`}
    >
      <Image
        src="/play/town.png"
        alt=""
        width={512}
        height={187}
        unoptimized
        priority
        className="h-44 w-full object-cover object-top [image-rendering:pixelated] sm:h-64"
      />
      <span className="flex flex-col items-center justify-between gap-4 p-4 text-center sm:flex-row sm:text-left">
        <span>
          <span className="block text-sm leading-relaxed text-[#ffd166] sm:text-base">Walk around my world</span>
          <span className="mt-2 block text-[10px] leading-relaxed">Visit my projects, or play football in the stadium.</span>
        </span>
        <span className="pixel-button shrink-0 text-base group-hover:bg-[#ffe08a]">Play</span>
      </span>
    </Link>
  )
}
