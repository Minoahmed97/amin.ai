declare module "word-extractor" {
  class WordExtractor {
    extract(input: Buffer | Uint8Array): Promise<{
      getBody(): string;
      getHeaders?: () => string;
      getFootnotes?: () => string;
    }>;
  }
  export = WordExtractor;
}
