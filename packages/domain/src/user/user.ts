import { type UserId, newUserId } from '@horizon/shared-utils';
import { newNanoId } from '@horizon/shared-utils';
import { AggregateRoot } from '../shared/aggregate-root.js';
import { createDomainEvent } from '../shared/domain-event.js';
import { Email } from './email.js';
import type { Role } from './role.js';

export interface UserProps {
  readonly email: Email;
  readonly hashedPassword: string | null;
  readonly displayName: string | null;
  readonly role: Role;
  readonly isActive: boolean;
  readonly emailVerified: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export class User extends AggregateRoot<UserId> {
  private constructor(
    id: UserId,
    private props: UserProps,
  ) {
    super(id);
  }

  static register(input: {
    email: string;
    hashedPassword: string | null;
    displayName?: string | null;
    role?: Role;
  }): User {
    const email = Email.create(input.email);
    const id = newUserId();
    const now = new Date();
    const user = new User(id, {
      email,
      hashedPassword: input.hashedPassword,
      displayName: input.displayName ?? null,
      role: input.role ?? 'user',
      isActive: true,
      emailVerified: false,
      createdAt: now,
      updatedAt: now,
    });
    user.addEvent(
      createDomainEvent(
        'user.registered',
        id,
        { userId: id, email: email.value, role: user.props.role },
        newNanoId(),
      ),
    );
    return user;
  }

  static restore(id: UserId, props: UserProps): User {
    return new User(id, props);
  }

  get email(): Email {
    return this.props.email;
  }
  get role(): Role {
    return this.props.role;
  }
  get hashedPassword(): string | null {
    return this.props.hashedPassword;
  }
  get displayName(): string | null {
    return this.props.displayName;
  }
  get isActive(): boolean {
    return this.props.isActive;
  }
  get emailVerified(): boolean {
    return this.props.emailVerified;
  }
  get createdAt(): Date {
    return this.props.createdAt;
  }

  changePassword(newHash: string): void {
    this.props = { ...this.props, hashedPassword: newHash, updatedAt: new Date() };
    this.addEvent(
      createDomainEvent('user.password_changed', this.id, { userId: this.id }, newNanoId()),
    );
  }

  rename(displayName: string | null): void {
    this.props = { ...this.props, displayName, updatedAt: new Date() };
  }

  verifyEmail(): void {
    this.props = { ...this.props, emailVerified: true, updatedAt: new Date() };
  }

  deactivate(reason?: string): void {
    if (!this.props.isActive) return;
    this.props = { ...this.props, isActive: false, updatedAt: new Date() };
    this.addEvent(
      createDomainEvent(
        'user.deactivated',
        this.id,
        { userId: this.id, ...(reason && { reason }) },
        newNanoId(),
      ),
    );
  }
}
