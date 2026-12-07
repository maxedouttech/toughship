export class RegisterError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.name = 'RegisterError';
    this.code = code;
    this.status = status;
  }
}
