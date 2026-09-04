export class FamilyCreatedEvent {
  constructor(
    public readonly familyId: string,
    public readonly parentId: string,
    public readonly familyName: string,
  ) {}
}

export class FamilyMemberAddedEvent {
  constructor(
    public readonly familyId: string,
    public readonly userId: string,
  ) {}
}
