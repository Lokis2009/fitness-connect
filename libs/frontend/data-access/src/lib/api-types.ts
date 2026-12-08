import type { components, operations } from '@fitness-connect/api-contract';

type Schemas = components['schemas'];

/** A user role, as defined by the API contract. */
export type Role = Schemas['Role'];
/** A user, as returned by `GET /v1/me`. */
export type User = Schemas['User'];
/** Response body of `GET /v1/health`. */
export type HealthStatus = Schemas['HealthStatus'];
/** Request body of `POST /v1/dev/login`. */
export type DevLoginRequest = Schemas['DevLoginRequest'];
/** Response body of `POST /v1/dev/login`. */
export type DevLoginResponse = Schemas['DevLoginResponse'];
/** RFC 9457 problem details, the shape of every API error body. */
export type Problem = Schemas['Problem'];
/** Admin approval status of a trainer: `incomplete`, `submitted`, `changes_requested` or `approved`. */
export type TrainerStatus = Schemas['TrainerStatus'];
/** A pending booking request the trainer can accept or decline. */
export type BookingRequest = Schemas['BookingRequest'];
/** Response body of `GET /v1/trainers/me/booking-requests`. */
export type BookingRequestList = Schemas['BookingRequestList'];
/** A confirmed session. */
export type Session = Schemas['Session'];
/** Response body of `GET /v1/trainers/me/sessions`. */
export type SessionList = Schemas['SessionList'];
/** The result of accepting or declining a booking. */
export type Booking = Schemas['Booking'];
/** A user as listed by `GET /v1/admin/users`. */
export type AdminUser = Schemas['AdminUser'];
/** Response body of `GET /v1/admin/users`: one page of users. */
export type UserPage = Schemas['UserPage'];
/** Query of `GET /v1/admin/users`. All members are optional. */
export type ListUsersQuery = NonNullable<operations['listUsers']['parameters']['query']>;
