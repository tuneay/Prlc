/** Text with what still needs filling marked: unfilled {{placeholders}} red, [manual parts] amber. */
export function Marked({ text }: { text: string }) {
  return text.split(/(\{\{\s*\w+\s*\}\}|\[[^\]\n]{1,80}\])/g).map((part, i) =>
    i % 2 === 0 ? (
      part
    ) : (
      <mark
        key={i}
        className={`rounded px-0.5 ${
          part.startsWith("{{")
            ? "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"
            : "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200"
        }`}
      >
        {part}
      </mark>
    ),
  );
}
