# Manual ODO — #62

Reading-to-Entry mapping now supplies the internal title Cập nhật ODO required
by GarageRules. Public DTOs, schema, chronology, row locks, archive guards,
version checks and role permissions are unchanged.

Regression coverage extends SharedVehicleOdometerTests with owner update,
reload/delete, stale version, invalid ODO/future date, and Manager/Contributor
update denial. Browser acceptance must use a disposable test account/database;
never seed or mutate NAS data for this check.

## Validation
- dotnet build iCareX.slnx -p:UseAppHost=false -v quiet: passed, 0 warnings/errors.
- dotnet test src/iCareX.UnitTests -v quiet: 53 passed.
- Integration filter Category=Host OR SharedVehicleManagerEditsAndContributorAddsOdoWithoutChangingOwnerOrCreator: 22 passed, including PostgreSQL 18 Testcontainers.
- python tools/contracts/generate_typescript.py --check: passed.
- Initial DB attempts blocked by stopped Docker; after starting Docker Desktop the regression passed.
- Browser E2E not run: no browser automation capability available in this session. PR remains Draft pending browser acceptance.
