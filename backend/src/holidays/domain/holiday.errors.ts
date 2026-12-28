export class HolidayDomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class HolidayValidationError extends HolidayDomainError {}

export class HolidayNotFoundError extends HolidayDomainError {}

export class HolidayConflictError extends HolidayDomainError {}
