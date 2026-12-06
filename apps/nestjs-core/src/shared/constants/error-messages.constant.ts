export const ERROR_MESSAGES = {
  DEV: {
    RATE_LIMIT_EXCEEDED: 'Too many requests. Please wait before trying again.',
    RATE_LIMIT_UNAVAILABLE:
      'Rate limit storage is temporarily unavailable. Please retry shortly.',
    // Auth & Gateway
    UNAUTHORIZED_TOKEN_MISSING: '[DEV] Token not provided',
    UNAUTHORIZED_INVALID_GOOGLE_TOKEN: '[DEV] Invalid Google Token',
    UNAUTHORIZED_GOOGLE_AUTH_FAILED: '[DEV] Google authentication failed',
    BAD_REQUEST_ONLY_GOOGLE_LOGIN:
      '[DEV] Only Google login is supported for now',

    // Family & Roles
    NOT_FOUND_FAMILY: '[DEV] Family not found',
    NOT_FOUND_KID: '[DEV] Kid not found',
    NOT_FOUND_KID_IN_FAMILY: '[DEV] Kid not found in this family',
    UNAUTHORIZED_ONLY_PARENTS_UPDATE_KID:
      '[DEV] Only parents can update kid profiles',
    UNAUTHORIZED_ONLY_PARENTS_DELETE_KID:
      '[DEV] Only parents can delete kid profiles',
    UNAUTHORIZED_ONLY_PARENTS_UPDATE_FAMILY:
      '[DEV] Only parents can update family details',
    UNAUTHORIZED_NOT_A_PARENT: '[DEV] User is not a parent of this family',
    UNAUTHORIZED_ONLY_PARENT_LEFT:
      '[DEV] You are the only parent left. You cannot leave the family without deleting it.',
    UNAUTHORIZED_ONLY_PARENTS_INVITE: '[DEV] Only parents can invite',

    // Chores
    UNAUTHORIZED_ONLY_PARENTS_CREATE_CHORE:
      '[DEV] Only parents can create chores',
    UNAUTHORIZED_ONLY_PARENTS_DELETE_CHORE:
      '[DEV] Only parents can delete chores',
    NOT_FOUND_CHORE: '[DEV] Chore not found',
    NOT_FOUND_CHORE_OR_DENIED: '[DEV] Chore not found or access denied',
    BAD_REQUEST_CHORE_NOT_PENDING: '[DEV] Chore is not in PENDING status',
    BAD_REQUEST_CHORE_NOT_WAITING: '[DEV] Chore is not WAITING_APPROVAL',
    BAD_REQUEST_PROOF_REQUIRED: '[DEV] Proof image is required for this chore',

    // Shop & Inventory
    UNAUTHORIZED_ONLY_PARENTS_CREATE_REWARD:
      '[DEV] Only parents can create custom rewards',
    UNAUTHORIZED_ONLY_PARENTS_CONSUME_REWARD:
      '[DEV] Only parents can consume rewards',
    NOT_FOUND_ITEM: '[DEV] Item not found',
    NOT_FOUND_INVENTORY_ITEM: '[DEV] Inventory item not found',
    NOT_FOUND_INVENTORY_IN_FAMILY:
      '[DEV] Inventory item not found in this family',
    BAD_REQUEST_NOT_ENOUGH_STARS: '[DEV] Not enough stars',
    BAD_REQUEST_NOT_ENOUGH_STARS_CONCURRENCY:
      '[DEV] Not enough stars (Concurrency check)',
    BAD_REQUEST_CANNOT_EQUIP_REAL_REWARD: '[DEV] Cannot equip a real reward',
    BAD_REQUEST_ONLY_REAL_REWARD_CONSUMED:
      '[DEV] Only REAL_REWARD can be consumed',
    BAD_REQUEST_REWARD_ALREADY_CONSUMED: '[DEV] Reward is already consumed',
    BAD_REQUEST_LEVEL_REQUIREMENT:
      '[DEV] Level requirement not met to buy this item',

    // Gamification & Ledger
    BAD_REQUEST_NOT_ENOUGH_RETRO_TICKETS:
      '[DEV] Not enough retroactive tickets',
    BAD_REQUEST_AMOUNT_POSITIVE: '[DEV] Amount must be positive',
    BAD_REQUEST_CANNOT_TRANSFER_SELF: '[DEV] Cannot transfer to yourself',
    BAD_REQUEST_USERS_NOT_IN_FAMILY:
      '[DEV] One or both users not found in this family',
    BAD_REQUEST_USER_NOT_FOUND: '[DEV] User not found',
  },
  PROD: {
    RATE_LIMIT_EXCEEDED: 'Bạn thao tác quá nhanh. Vui lòng chờ rồi thử lại.',
    RATE_LIMIT_UNAVAILABLE: 'Hệ thống đang bận. Vui lòng thử lại sau ít giây.',
    // Auth & Gateway
    UNAUTHORIZED_TOKEN_MISSING: 'Token not provided',
    UNAUTHORIZED_INVALID_GOOGLE_TOKEN: 'Invalid Google Token',
    UNAUTHORIZED_GOOGLE_AUTH_FAILED: 'Google authentication failed',
    BAD_REQUEST_ONLY_GOOGLE_LOGIN: 'Only Google login is supported for now',

    // Family & Roles
    NOT_FOUND_FAMILY: 'Family not found',
    NOT_FOUND_KID: 'Kid not found',
    NOT_FOUND_KID_IN_FAMILY: 'Kid not found in this family',
    UNAUTHORIZED_ONLY_PARENTS_UPDATE_KID:
      'Only parents can update kid profiles',
    UNAUTHORIZED_ONLY_PARENTS_DELETE_KID:
      'Only parents can delete kid profiles',
    UNAUTHORIZED_ONLY_PARENTS_UPDATE_FAMILY:
      'Only parents can update family details',
    UNAUTHORIZED_NOT_A_PARENT: 'User is not a parent of this family',
    UNAUTHORIZED_ONLY_PARENT_LEFT:
      'You are the only parent left. You cannot leave the family without deleting it.',
    UNAUTHORIZED_ONLY_PARENTS_INVITE: 'Only parents can invite',

    // Chores
    UNAUTHORIZED_ONLY_PARENTS_CREATE_CHORE: 'Only parents can create chores',
    UNAUTHORIZED_ONLY_PARENTS_DELETE_CHORE: 'Only parents can delete chores',
    NOT_FOUND_CHORE: 'Chore not found',
    NOT_FOUND_CHORE_OR_DENIED: 'Chore not found or access denied',
    BAD_REQUEST_CHORE_NOT_PENDING: 'Chore is not in PENDING status',
    BAD_REQUEST_CHORE_NOT_WAITING: 'Chore is not WAITING_APPROVAL',
    BAD_REQUEST_PROOF_REQUIRED: 'Proof image is required for this chore',

    // Shop & Inventory
    UNAUTHORIZED_ONLY_PARENTS_CREATE_REWARD:
      'Only parents can create custom rewards',
    UNAUTHORIZED_ONLY_PARENTS_CONSUME_REWARD:
      'Only parents can consume rewards',
    NOT_FOUND_ITEM: 'Item not found',
    NOT_FOUND_INVENTORY_ITEM: 'Inventory item not found',
    NOT_FOUND_INVENTORY_IN_FAMILY: 'Inventory item not found in this family',
    BAD_REQUEST_NOT_ENOUGH_STARS: 'Not enough stars',
    BAD_REQUEST_NOT_ENOUGH_STARS_CONCURRENCY: 'Not enough stars',
    BAD_REQUEST_CANNOT_EQUIP_REAL_REWARD: 'Cannot equip a real reward',
    BAD_REQUEST_ONLY_REAL_REWARD_CONSUMED: 'Only REAL_REWARD can be consumed',
    BAD_REQUEST_REWARD_ALREADY_CONSUMED: 'Reward is already consumed',
    BAD_REQUEST_LEVEL_REQUIREMENT: 'Level requirement not met to buy this item',

    // Gamification & Ledger
    BAD_REQUEST_NOT_ENOUGH_RETRO_TICKETS: 'Not enough retroactive tickets',
    BAD_REQUEST_AMOUNT_POSITIVE: 'Amount must be positive',
    BAD_REQUEST_CANNOT_TRANSFER_SELF: 'Cannot transfer to yourself',
    BAD_REQUEST_USERS_NOT_IN_FAMILY:
      'One or both users not found in this family',
    BAD_REQUEST_USER_NOT_FOUND: 'User not found',
  },
};
