import { z } from 'zod';
import { requiredText } from './common.js';

const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 200;
const MAX_EMAIL_LENGTH = 254; // the longest an email address can be

const text = (label: string) =>
  z.string({
    error: (issue) => (issue.input === undefined ? `${label} is required` : `${label} must be text`),
  });

// Stored in lower case and compared ignoring case (see users_email_idx).
const loginEmail = text('Email').trim().toLowerCase().min(1, 'Email is required');

const newEmail = loginEmail
  .max(MAX_EMAIL_LENGTH, `Email must be ${MAX_EMAIL_LENGTH} characters or fewer`)
  .pipe(z.email('Enter a valid email address, like name@agency.com'));

// Never trimmed: spaces in a password are part of it.
const newPassword = text('Password')
  .min(MIN_PASSWORD_LENGTH, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`)
  .max(MAX_PASSWORD_LENGTH, `Password must be ${MAX_PASSWORD_LENGTH} characters or fewer`);

/** Creating an account creates a new agency, with this user as its first member. */
export const registerSchema = z.strictObject({
  agencyName: requiredText('Agency name', 200),
  email: newEmail,
  password: newPassword,
});

// No format or length rules here: a wrong email or password simply does not match.
export const logInSchema = z.strictObject({
  email: loginEmail,
  password: text('Password').min(1, 'Password is required'),
});

export type RegisterInput = z.output<typeof registerSchema>;
export type LogInInput = z.output<typeof logInSchema>;
