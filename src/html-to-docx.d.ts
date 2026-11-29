declare module "html-to-docx" {
  interface HtmlToDocxOptions {
    title?: string;
    creator?: string;
    font?: string;
    fontSize?: number;
    lang?: string;
    decodeUnicode?: boolean;
  }

  export default function htmlToDocx(
    html: string,
    header?: string | null,
    options?: HtmlToDocxOptions,
    footer?: string,
  ): Promise<Buffer | Blob>;
}
