import { experience } from "@/lib/content"

/** Jobs and education, on the home page and in the house in town. */
export default function Timeline() {
  return (
    <ol>
      {experience.map((entry) => (
        <li key={entry.title} className="relative border-l border-border pb-8 pl-6 last:border-transparent last:pb-0">
          <span aria-hidden className="absolute -left-[5px] top-2 h-2 w-2 rounded-full bg-primary ring-4 ring-card" />
          <div className="flex flex-col gap-x-4 gap-y-2 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h3 className="font-semibold text-foreground">{entry.title}</h3>
              <p className="text-sm text-muted-foreground">{entry.place}</p>
            </div>
            <ul className="flex flex-wrap gap-2 sm:flex-col sm:items-end" aria-label="Dates">
              {entry.dates.map((dates) => (
                <li key={dates} className="whitespace-nowrap text-sm text-muted-foreground">
                  {dates}
                </li>
              ))}
            </ul>
          </div>
          {entry.points.length > 0 && (
            <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm leading-relaxed marker:text-muted-foreground">
              {entry.points.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ol>
  )
}
