import Image from "next/image"
import Link from "next/link"
import { pixelStyle } from "@/lib/content"

/** The top of the home page: into the game, or down to the work. */
export default function PlayBanner() {
  return (
    <section
      aria-label="Start here"
      className="panel mx-auto mt-8 max-w-3xl overflow-hidden"
    >
      {/* The Play button below goes to the same place, so this isn't a second stop for the keyboard. */}
      <Link href="/play" prefetch={false} tabIndex={-1} aria-hidden className="block overflow-hidden">
        <Image
          src="/play/town.png"
          alt=""
          width={512}
          height={187}
          unoptimized
          priority
          className="h-44 w-full object-cover object-top transition-transform duration-500 [image-rendering:pixelated] motion-safe:hover:scale-[1.03] sm:h-64"
        />
      </Link>
      <div className="flex flex-col items-center justify-between gap-5 border-t border-border p-5 text-center md:flex-row md:text-left">
        <div>
          <p className="font-pixel text-xs leading-relaxed">Walk around my world</p>
          <p className="mt-1.5 text-sm text-muted-foreground">Visit my projects, or play football in the stadium.</p>
          <p className="mt-1.5 text-xs text-muted-foreground">{pixelStyle.long}{" "}<Link href="/projects/fourth-and-arsh" className="text-primary underline underline-offset-4">How it works</Link></p>
        </div>
        <div className="flex shrink-0 flex-wrap justify-center gap-3">
          <Link href="/play" prefetch={false} className="btn btn-primary !px-6">
            Play
          </Link>
          <a href="#work" className="btn">
            View my work
          </a>
        </div>
      </div>
    </section>
  )
}
