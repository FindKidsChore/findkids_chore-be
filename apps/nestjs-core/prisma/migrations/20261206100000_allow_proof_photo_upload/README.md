Adds `User.allowProofPhotoUpload BOOLEAN NOT NULL DEFAULT false` without changing existing profile or proof data. Apply the migration before starting the updated API; existing clients may omit the optional setting and retain the saved value.

The previous API can run with the extra column left in place. To remove the feature, roll back the clients/API first and leave the column until a later cleanup migration. Dropping the column loses per-child preferences; export `id` and `allowProofPhotoUpload` to protected storage first if those preferences must be recovered. No rollback or database migration is run by this change.

Verification: HTTP tests exercise validation, family/parent scope, per-child isolation, preserving omitted values and true/false readback with mocked persistence. PostgreSQL migration and device picker/upload checks require their respective environments.
