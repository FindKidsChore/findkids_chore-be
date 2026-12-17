import { UploadService } from './upload.service';
describe('Upload after profile deletion', () => {
  function setup() {
    const service: any = Object.create(UploadService.prototype);
    service.prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'parent',
          role: 'PARENT',
          familyId: 'family',
        }),
        findFirst: jest.fn().mockResolvedValue(null),
        count: jest.fn().mockResolvedValue(1),
      },
      assignedChore: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    return service;
  }
  it('rejects removed subjects, source chores and direct peers before signing', async () => {
    const service = setup();
    await expect(
      service.authorizeContext('parent', { targetUserId: 'removed' }),
    ).rejects.toThrow();
    await expect(
      service.authorizeContext('parent', { choreId: 'removed-task' }),
    ).rejects.toThrow();
    await expect(
      service.authorizeContext('parent', {
        category: 'chat_image',
        threadId: 'parent_removed',
      }),
    ).rejects.toThrow();
    service.prisma.user.findUnique.mockResolvedValue(null);
    await expect(service.authorizeContext('removed', {})).rejects.toThrow();
  });
  it('allows current own avatar/family chat and blocks another family', async () => {
    const service = setup();
    await expect(
      service.authorizeContext('parent', { category: 'avatar' }),
    ).resolves.toBeUndefined();
    await expect(
      service.authorizeContext('parent', {
        category: 'chat_image',
        threadId: 'FAMILY_family',
      }),
    ).resolves.toBeUndefined();
    await expect(
      service.authorizeContext('parent', {
        category: 'chat_image',
        threadId: 'FAMILY_other',
      }),
    ).rejects.toThrow();
  });
});
