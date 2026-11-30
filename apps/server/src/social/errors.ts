export class SocialError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode: number, code: string) {
    super(message);
    this.name = "SocialError";
    this.statusCode = statusCode;
    this.code = code;
  }
}
