using iCareX.Application.Features.Authorization.Contracts;
using Microsoft.Extensions.DependencyInjection;
using iCareX.Application.Features.Identity.Contracts;
using iCareX.Shared.Contracts.Identity;
using iCareX.Application.Features.Vehicles.Contracts;
using iCareX.Shared.Contracts.Vehicles;
using iCareX.Infrastructure.Repositories;
using iCareX.Infrastructure.Services.Implementations;

namespace iCareX.Infrastructure.Services;

public static class ServiceCollectionExtensions
{
    public static IServiceCollection AddInfrastructureServices(this IServiceCollection services)
    {
        services.AddOptions<MaintenanceDeliveryOptions>().BindConfiguration("MaintenanceDelivery");
        services.AddScoped<iCareX.Application.Features.Maintenance.IReminderService, ReminderService>();
        services.AddScoped<IAuthRepository, AuthRepository>();
        services.AddScoped<IAuthService, AuthService>();
        services.AddScoped<IAccountAvatarService, AccountAvatarService>();
        services.AddOptions<AccountEmailOptions>().BindConfiguration("AccountEmail");
        services.AddScoped<IAccountEmailSender, AccountEmailSender>();
        services.AddScoped<IAccountSecurityService, AccountSecurityService>();
        services.AddScoped<IUserSettingsService, UserSettingsService>();
        services.AddScoped<VehicleRepository>();
        services.AddScoped<IVehicleMembershipResolver, VehicleMembershipResolver>();
        services.AddScoped<IVehicleAccessService, VehicleAccessService>();
        services.AddScoped<IVehicleMemberService, VehicleMemberService>();
        services.AddScoped<IVehicleInvitationService, VehicleInvitationService>();
        services.AddScoped<IVehicleOwnershipTransferService, VehicleOwnershipTransferService>();
        services.AddScoped<IVehicleService, VehicleService>();
        services.AddScoped<iCareX.Application.Features.Records.IRecordService, RecordService>();
        services.AddScoped<iCareX.Application.Features.Maintenance.IPlanService, PlanService>();
        services.AddScoped<iCareX.Application.Features.Reports.IReportService, ReportService>();
        services.AddScoped<IVehicleCatalogService, VehicleCatalogService>();
        return services;
    }
}
