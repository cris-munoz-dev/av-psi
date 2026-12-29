export class AppointmentDomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class AppointmentValidationError extends AppointmentDomainError {}

export class SlotUnavailableError extends AppointmentDomainError {}

export class AppointmentNotFoundError extends AppointmentDomainError {}

export class AvailabilityConfigError extends AppointmentValidationError {}
