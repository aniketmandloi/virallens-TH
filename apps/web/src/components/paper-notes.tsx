export function PaperNotes() {
  return (
    <div className="hidden w-104 shrink-0 lg:block">
      <div className="ruled-paper ml-auto w-80 rotate-3 rounded-sm border bg-card pt-8 pr-6 pb-32 pl-12 text-[0.9375rem] leading-8 shadow-window before:absolute before:inset-y-0 before:left-8 before:w-px before:bg-primary/30">
        <h2 className="mb-8 font-handwritten text-3xl leading-8 font-bold">
          Files it reads
        </h2>
        <ul>
          <li>PDF, DOCX, TXT and Markdown</li>
          <li>Up to 20 MB each</li>
          <li>Up to 100 MB in total</li>
        </ul>
      </div>
      <p className="-mt-24 w-56 -rotate-6 rounded-sm bg-note px-6 pt-8 pb-10 font-handwritten text-2xl leading-7 font-semibold shadow-window">
        Every answer cites the passages it came from. If your documents
        don&apos;t have the answer, you&apos;ll be told so.
      </p>
    </div>
  );
}
