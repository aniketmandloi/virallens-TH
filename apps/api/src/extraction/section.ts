export type Section = {
  pageIndex: number | null;
  pageLabel: string | null;
  heading: string | null;
  text: string;
};

export type Extraction = {
  sections: Section[];
  pageCount: number | null;
  unsearchablePages: number[];
};

// Its message is shown to the user as the reason the document failed.
export class UnprocessableFileError extends Error {}

export const unsupportedFileMessage =
  "Only PDF, DOCX, TXT and Markdown files are supported.";
