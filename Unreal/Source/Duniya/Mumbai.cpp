#include "Mumbai.h"
#include "MumbaiScene.h"
#include "KabirAnim.h"
#include "Misc/App.h"
#include "Animation/AnimSequence.h"
#include "Camera/CameraComponent.h"
#include "Components/DirectionalLightComponent.h"
#include "Components/ExponentialHeightFogComponent.h"
#include "Components/SkeletalMeshComponent.h"
#include "Components/SkyAtmosphereComponent.h"
#include "Components/SkyLightComponent.h"
#include "Components/VolumetricCloudComponent.h"
#include "Components/PointLightComponent.h"
#include "Engine/Texture2D.h"
#include "Engine/Canvas.h"
#include "Engine/Engine.h"
#include "Engine/SkeletalMesh.h"
#include "GameFramework/PlayerController.h"
#include "InputCoreTypes.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "ProceduralMeshComponent.h"
#include "UnrealClient.h"

namespace
{
const TCHAR* Names[] = {TEXT("Fort District"), TEXT("Girgaum Chowpatty"), TEXT("Bandra-Worli Sea Link"),
                        TEXT("Apollo Bunder")};
const TCHAR* Shots[] = {TEXT("Fort"), TEXT("Chowpatty"), TEXT("SeaLink"), TEXT("Gateway")};

void ArabianSea(USceneComponent* Root, UTexture2D* Breeze)
{
    auto* Water = Mumbai::Part<UProceduralMeshComponent>(Root);
    Water->SetCollisionEnabled(ECollisionEnabled::NoCollision);
    Water->SetCastShadow(false);
    TArray<FVector> Points, Normals;
    TArray<FColor> Colors;
    TArray<int32> Indices;
    FRandomStream Rng(734);
    constexpr int N = 440;
    for (int Y = 0; Y <= N; Y++)
    {
        for (int X = 0; X <= N; X++)
        {
            const double H = FMath::Sin(.73 * X + .32 * Y) * 5 + Rng.FRandRange(-5, 5);
            Points.Emplace((X - N / 2) * 360., -1300. - Y * 310., -155. + H);
            Normals.Add(FVector::UpVector);
            Colors.Emplace(8 + H * .4, 32 + H, 45 + H, 255);
            const int I = Y * (N + 1) + X;
            if (X && Y)
                Indices.Append({I - N - 2, I - N - 1, I, I - N - 2, I, I - 1});
        }
    }
    Water->CreateMeshSection(0, Points, Indices, Normals, {}, Colors, {}, false);
    auto* Mat = UMaterialInstanceDynamic::Create(
        LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/Mumbai/M_ArabianSea.M_ArabianSea")), Root);
    Mat->SetTextureParameterValue(TEXT("Breeze"), Breeze);
    Water->SetMaterial(0, Mat);
}
} // namespace

AMumbaiMode::AMumbaiMode()
{
    DefaultPawnClass = AMumbaiPawn::StaticClass();
    HUDClass = AMumbaiHUD::StaticClass();
}

AMumbaiPawn::AMumbaiPawn()
{
    PrimaryActorTick.bCanEverTick = true;
    SetRootComponent(CreateDefaultSubobject<USceneComponent>(TEXT("Mumbai")));
    Lens = CreateDefaultSubobject<UCameraComponent>(TEXT("ChaseCamera"));
    Lens->SetupAttachment(RootComponent);
    Lens->SetFieldOfView(80.6f);
}

void AMumbaiPawn::BeginPlay()
{
    Super::BeginPlay();
    SetActorTransform(FTransform::Identity);
    bCapture = FParse::Param(FCommandLine::Get(), TEXT("MumbaiCapture"));
    bVehicleCapture = FParse::Param(FCommandLine::Get(), TEXT("MumbaiVehicles"));
    bPoseCapture = FParse::Param(FCommandLine::Get(), TEXT("MumbaiPoses"));
    bDetailCapture = FParse::Param(FCommandLine::Get(), TEXT("MumbaiDetail"));
    bMotionCapture = FParse::Param(FCommandLine::Get(), TEXT("MumbaiMotion"));
    if (bMotionCapture)
    {
        FApp::SetFixedDeltaTime(1. / 30.);
        FApp::SetUseFixedTimeStep(true);
        IFileManager::Get().MakeDirectory(*(FPaths::ProjectSavedDir() / TEXT("Motion")), true);
    }
    Ready = LoadMumbai();
    if (!Ready)
    {
        UE_LOG(LogTemp, Error, TEXT("Mumbai data missing or invalid. Run node Unreal/Tools/export-mumbai.mjs"));
        if (bCapture || bMotionCapture || bVehicleCapture || bPoseCapture || bDetailCapture)
            FPlatformMisc::RequestExitWithStatus(false, 1);
        return;
    }
    ArabianSea(RootComponent, Images[Detail[0]]);
    Atmosphere = Mumbai::Part<USkyAtmosphereComponent>(RootComponent);
    Sky = Mumbai::Part<USkyLightComponent>(RootComponent);
    Sky->SetRealTimeCapture(true);
    auto* Clouds = Mumbai::Part<UVolumetricCloudComponent>(RootComponent);
    Clouds->SetMaterial(LoadObject<UMaterialInterface>(
        nullptr,
        TEXT("/Engine/EngineSky/VolumetricClouds/m_SimpleVolumetricCloud_Inst.m_SimpleVolumetricCloud_Inst")));
    Clouds->SetLayerBottomAltitude(2.2f);
    Clouds->SetLayerHeight(3.6f);
    Clouds->SetViewSampleCountScale(.7f);
    Sun = Mumbai::Part<UDirectionalLightComponent>(RootComponent);
    Sun->SetAtmosphereSunLight(true);
    Sun->SetCastRaytracedShadows(ECastRayTracedShadow::Enabled);
    Sun->SetDynamicShadowDistanceMovableLight(18000);
    Sun->SetLightSourceAngle(1.65f);
    Sun->ContactShadowLength = .035f;
    Sun->SetShadowBias(.33f);
    // Broad, diffuse light reflected from the buildings lining Fort's streets.
    StreetBounce = Mumbai::Part<UDirectionalLightComponent>(RootComponent);
    StreetBounce->SetCastShadows(false);
    StreetBounce->SetAtmosphereSunLight(false);
    StreetBounce->SetRelativeRotation(FRotator(-36, -35, 0));
    StreetBounce->SetLightColor(FLinearColor(.78f, .87f, 1), false);
    StreetBounce->SetSpecularScale(0);
    StreetBounce->SetIntensity(.68f);
    Haze = Mumbai::Part<UExponentialHeightFogComponent>(RootComponent);
    Haze->SetFogHeightFalloff(.21f);
    Haze->SetFogMaxOpacity(.80f);
    Haze->SetVolumetricFog(true);
    Haze->SetVolumetricFogDistance(18500);
    Haze->SetVolumetricFogScatteringDistribution(.45f);
    FPostProcessSettings& Grade = Lens->PostProcessSettings;
    Grade.bOverride_ColorSaturation = true;
    Grade.ColorSaturation = FVector4(.95, .97, 1, .86);
    Grade.bOverride_VignetteIntensity = true;
    Grade.VignetteIntensity = .38f;
    Grade.bOverride_BloomIntensity = true;
    Grade.BloomIntensity = .38f;
    Grade.bOverride_LocalExposureHighlightContrastScale = true;
    Grade.LocalExposureHighlightContrastScale = .83f;
    Grade.bOverride_LocalExposureShadowContrastScale = true;
    Grade.LocalExposureShadowContrastScale = .80f;
    BuildKabir();
    Arrive(0);
}

void AMumbaiPawn::BuildKabir()
{
    Hero = Mumbai::Part(RootComponent);
    const FString Folder = TEXT("/Game/Kabir/Kabir/SkeletalMeshes/Kabir");
    for (const TCHAR* Name : {TEXT("_Skin"), TEXT("_Leather"), TEXT("_Denim"), TEXT("_Hair"), TEXT("_Cloth")})
    {
        auto* Mesh = Mumbai::Part<USkeletalMeshComponent>(Hero);
        Mesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);
        Mesh->SetSkeletalMesh(LoadObject<USkeletalMesh>(nullptr, *(Folder + Name)));
        const FString Style =
            FCString::Strcmp(Name, TEXT("_Cloth")) == 0 ? TEXT("M_Jacket") : FString(TEXT("M_Kabir")) + (Name + 1);
        const FString MaterialPath = TEXT("/Game/Mumbai/") + Style + TEXT(".") + Style;
        if (auto* Material = LoadObject<UMaterialInterface>(nullptr, *MaterialPath))
        {
            Mesh->SetMaterial(0, Material);
            if (!Skin)
                SkinMaterial = Mesh->CreateDynamicMaterialInstance(0, Material);
        }
        Mesh->SetRelativeRotation(FRotator(0, -90, 0));
        if (Skin)
            Mesh->SetLeaderPoseComponent(Skin);
        else
            Skin = Mesh;
    }
    Skin->SetAnimInstanceClass(UKabirAnim::StaticClass());
    Skin->AddTickPrerequisiteActor(this);
    Animator = CastChecked<UKabirAnim>(Skin->GetAnimInstance());
    for (const TCHAR* Name : {TEXT("idle"), TEXT("walk"), TEXT("run")})
        Animator->Sequences.Add(LoadObject<UAnimSequence>(nullptr, *(Folder + Name)));
}

void AMumbaiPawn::LightCoast(bool Evening)
{
    const bool Bridge = District == 2;
    const bool Gateway = District == 3;
    Sun->SetRelativeRotation(Evening   ? FRotator(-1.3, 147, 0)
                             : Bridge  ? FRotator(-19, 48, 0)
                             : Gateway ? FRotator(-25, -44, 0)
                                       : FRotator(-44, 152, 0));
    StreetBounce->SetVisibility(District == 0);
    Sun->SetIntensity(Evening ? 1.2f : 8.5f);
    Sun->SetLightColor(Evening ? FLinearColor(1, .49f, .25f) : FLinearColor(1, .87f, .72f), false);
    Atmosphere->SetSkyLuminanceFactor(Evening ? FLinearColor(.44f, .78f, 2.8f) : FLinearColor(.76f, .86f, 1));
    Sky->SetIntensity(Evening ? 1.9f : District == 0 ? 3.6f : 1.35f);
    Haze->SetFogDensity(Evening ? .008f : Bridge ? .003f : District == 0 ? .010f : .006f);
    Haze->SetFogInscatteringColor(Evening ? FLinearColor(.16f, .115f, .19f) : FLinearColor(.38f, .37f, .34f));
    for (auto* Lamp : Promenade)
        Lamp->SetVisibility(Evening);
}

void AMumbaiPawn::Arrive(int32 Id)
{
    District = Id;
    Position = Spawn[Id];
    Floor = Position.Z;
    Vertical = Speed = 0;
    Zoom = DesiredZoom = 0.;
    Velocity = FVector::ZeroVector;
    Anticipation = Landing = Impact = 0;
    Animator->Motion = {};
    Yaw = Heading[Id] + (Id == 3 ? 4.58 : 0.);
    Facing = Heading[Id];
    Pitch = Id == 3 ? .69 : Id == 1 ? -8.36 : -5.67;
    Hero->SetRelativeLocationAndRotation(Position, FRotator(0, Facing, 0));
    LightCoast(Id == 1);
    Camera();
    UE_LOG(LogTemp, Display, TEXT("Mumbai arrival %s %s"), Names[Id], *Position.ToString());
}

void AMumbaiPawn::Camera(double Dt)
{
    Zoom = FMath::FInterpTo(Zoom, DesiredZoom, Dt, 8.);
    Lens->SetFieldOfView(80.6 - Zoom * 47.);
    const double TargetZ = Floor + 137. + 20. * Zoom + .55 * (Position.Z - Floor);
    CameraHeight = Dt <= 0 ? TargetZ : FMath::FInterpTo(CameraHeight, TargetZ, Dt, 13.);
    const FVector Focus(Position.X, Position.Y, CameraHeight);
    // A taxi can hide the body even when the lens clears its roof. Find a
    // clear sightline ahead of movement. Keep the movement heading unchanged.
    const auto ClearArc = [&](double Offset) {
        const FVector Ray = -FRotator(Pitch, Yaw + Offset, 0).Vector();
        for (double Ahead : {0., .16, .32})
        {
            const FVector Pivot = Focus + Velocity * Ahead;
            for (double D = 55; D <= 430 - Zoom * 266.; D += 20)
            {
                const FVector Point = Pivot + Ray * D;
                const int32 H = GridValue(Point);
                if (H == MIN_int16 && Offset != 0.)
                    return false;
                if (H > MIN_int16 && H < -31000 && Point.Z < H + 32000 + 74.)
                    return false;
            }
        }
        return true;
    };
    double Arc = 0.;
    if (Dt > 0 && (Speed > 1 || FMath::Abs(CameraOrbit) > .1) && !ClearArc(0.))
    {
        for (double A = 4.; A <= 44.; A += 4.)
        {
            const double Candidate = CameraOrbit < 0. ? -A : A;
            if (ClearArc(Candidate))
            {
                Arc = Candidate;
                break;
            }
            if (ClearArc(-Candidate))
            {
                Arc = -Candidate;
                break;
            }
        }
    }
    CameraOrbit = Dt <= 0 ? 0. : FMath::FInterpTo(CameraOrbit, Arc, Dt, Arc == 0. ? 3.7 : 9.);
    const FRotator View(Pitch, Yaw + CameraOrbit, 0);
    const FVector Back = -View.Vector();
    double Boom = 407 - Zoom * 266.;
    double Raise = 0.;
    for (double D = 45; D < Boom; D += 12)
    {
        const FVector Sample = Focus + Back * D;
        const int32 Value = GridValue(Sample);
        if (Value > MIN_int16 && Value < -31000 && Sample.Z >= Value + 32000 - 27.)
        {
            Raise = FMath::Max(Raise, Value + 32000 + 8. - Sample.Z);
            continue;
        }
        if (Value < -31000)
        {
            Boom = FMath::Max(92., D - 18);
            break;
        }
    }
    CameraDistance = Dt <= 0 ? Boom : FMath::FInterpTo(CameraDistance, Boom, Dt, Boom < CameraDistance ? 19. : 6.);
    RoofLift = Dt <= 0 ? Raise : FMath::FInterpTo(RoofLift, Raise, Dt, 9.);
    Lens->SetRelativeLocationAndRotation(Focus + Back * CameraDistance + FVector(0, 0, RoofLift), View);
    Hero->SetVisibility(CameraDistance > 105, true);
}

void AMumbaiPawn::Move(FVector Delta)
{
    const int Steps = FMath::Max(1, FMath::CeilToInt(Delta.Size() / 10));
    Delta /= Steps;
    auto Try = [&](FVector D) {
        const int32 H = Height(Position + D);
        if (H == MIN_int16 || H > Floor + 31)
            return false;
        Position += D;
        Floor = H;
        return true;
    };
    for (int I = 0; I < Steps; I++)
    {
        if (!Try(Delta))
        {
            Try({Delta.X, 0, 0});
            Try({0, Delta.Y, 0});
        }
    }
}

void AMumbaiPawn::Locomotion(FVector Direction, bool Sprint, bool Jump, double Dt)
{
    auto& S = Animator->Motion;
    const FVector Before = Position;
    const double PreviousFloor = Floor;
    const double LastSpeed = Speed, PreviousFacing = Facing;
    const bool WasGrounded = Position.Z <= Floor + .1;
    const double Accel = WasGrounded ? (Direction.IsNearlyZero() ? 2700. : 1880.) : 740.;
    Velocity = FMath::VInterpConstantTo(Velocity, Direction * (Sprint ? 580. : 186.), Dt, Accel);
    Move(Velocity * Dt);
    Velocity = (Position - Before) / FMath::Max(.0001, Dt);
    Speed = Velocity.Size2D();
    if (Speed > 2)
        Facing = FMath::FixedTurn(Facing, Velocity.Rotation().Yaw, Dt * (WasGrounded ? 640. : 310.));

    if (Jump && WasGrounded && Anticipation <= 0.)
    {
        Anticipation = .10;
        S.Lead = S.Cycle < .5 ? 1. : -1.;
    }
    double Gather = 0.;
    if (Anticipation > 0.)
    {
        Anticipation -= Dt;
        Gather = .70 * FMath::Sin(PI * (1. - FMath::Max(0., Anticipation) * 10.));
        if (Anticipation <= 0.)
            Vertical = 435.;
    }
    Position.Z += Vertical * Dt - 490. * Dt * Dt;
    Vertical -= 980. * Dt;
    if (Position.Z <= Floor)
    {
        if (!WasGrounded && Vertical < -140.)
        {
            Landing = .31;
            Impact = FMath::Clamp(-Vertical / 465., .25, 1.);
        }
        Position.Z = Floor;
        Vertical = 0.;
    }
    const double Flight = FMath::Max(0., Position.Z - Floor);
    const double Air = FMath::SmoothStep(0., 54., Flight);
    const double Stride = FMath::Lerp(141., 293., FMath::SmoothStep(186., 580., Speed));
    S.Time += Dt;
    if (SkinMaterial)
    {
        // Quick closure, slower release and an occasional paired blink.
        const double Cycle = FMath::Fmod(S.Time, 15.3);
        double Blink = 0.;
        for (double Start : {2.16, 6.24, 6.58, 10.43, 13.89})
        {
            const double Phase = Cycle - Start;
            Blink += FMath::SmoothStep(0., .074, Phase) * (1. - FMath::SmoothStep(.101, .227, Phase));
        }
        SkinMaterial->SetScalarParameterValue(TEXT("Blink"), Blink);
    }
    S.Cycle = FMath::Frac(S.Cycle + Speed * Dt / Stride * (1. - Air));
    auto Ease = [Dt](double A, double B, double Rate) { return FMath::Lerp(A, B, 1. - FMath::Exp(-Rate * Dt)); };
    S.Move = Ease(S.Move, FMath::SmoothStep(0., 162., Speed), 18.);
    S.Run = Ease(S.Run, FMath::SmoothStep(193., 492., Speed), 14.);
    S.Turn = Ease(
        S.Turn,
        FMath::Clamp(FMath::FindDeltaAngleDegrees(PreviousFacing, Facing) / FMath::Max(.01, Dt * 440.), -1., 1.),
        10.);
    const double Glance =
        14. * FMath::Sin(S.Time * 1.58) * FMath::SmoothStep(.27, .81, FMath::Sin(.69 * S.Time - .53));
    S.Look = Ease(S.Look,
                  FMath::Clamp(FMath::FindDeltaAngleDegrees(Facing, Yaw) + Glance, -43., 43.) * (1. - S.Move), 6.);
    S.Lean =
        Ease(S.Lean, FMath::Clamp((Speed - LastSpeed) / FMath::Max(.01, Dt * 210.), -5., 8.) + 2. * S.Run, 10.);
    S.Air = Air;
    S.Tuck = FMath::Clamp(1. - FMath::Square(Vertical / 460.), 0., 1.);
    Landing = FMath::Max(0., Landing - Dt);
    const double T = .31 - Landing;
    S.Compress =
        FMath::Max(Gather, Impact * FMath::SmoothStep(0., .09, T) * (1. - FMath::SmoothStep(.09, .31, T)));
    Hero->SetRelativeLocationAndRotation(Position, FRotator(0, Facing, 0));
    S.WaveTime += Dt;
    S.Wave = FMath::SmoothStep(0., .52, S.WaveTime) * (1. - FMath::SmoothStep(1.68, 2.29, S.WaveTime)) *
             (1. - S.Air) * (1. - S.Move) * (1. - S.Compress);
    // The last evaluated soles now follow the new root. Probe on the game
    // thread and pass only support offsets and angles to the pose worker.
    for (int I = 0; I < 2; ++I)
    {
        const FVector Heel = Skin->GetSocketLocation(I ? TEXT("RightFoot") : TEXT("LeftFoot"));
        const FVector Toe = Skin->GetSocketLocation(I ? TEXT("RightToeBase") : TEXT("LeftToeBase"));
        const FVector Forward = (Toe - Heel).GetSafeNormal2D();
        auto Probe = [&](FVector P) {
            const double Offset = Height(P) - Floor;
            return FMath::Abs(Offset) <= 24. ? Offset : 0.;
        };
        const double A = Probe(Heel - Forward * 5.), B = Probe(Toe + Forward * 6.);
        const double Rise = Probe(Toe + Forward * 21.) - Probe(Heel - Forward * 19.);
        // A sharp height discontinuity is a step, not an inclined shoe.
        const double Angle = FMath::Abs(Rise) <= 8. ? FMath::Atan2(Rise, 50.) : 0.;
        // Keep the planted foot in world space when the body crosses a step.
        const double LastSupport = FMath::Clamp(S.Support[I] + PreviousFloor - Floor, -24., 24.);
        S.Support[I] = Ease(LastSupport, FMath::Abs(A - B) > 5. ? FMath::Max(A, B) : .5 * (A + B), 28.);
        S.Slope[I] = Ease(S.Slope[I], Angle, 18.);
    }
    if (bMotionCapture && Frame % 10 == 0)
        UE_LOG(LogTemp, Display,
               TEXT("Kabir frame %d speed %.1f height %.1f run %.2f air %.2f landing %.2f boom %.1f"), Frame,
               Speed, Flight, S.Run, S.Air, S.Compress, CameraDistance);
}

void AMumbaiPawn::CaptureDetails()
{
    struct FView
    {
        const TCHAR* Name;
        FVector Eye, Aim;
        double Fov;
    };
    static const FView Views[] = {{TEXT("Portrait"), {124, -43, 162}, {0, 0, 159}, 35.4},
                                  {TEXT("KabirFull"), {359, 56, 117}, {0, 0, 90}, 56},
                                  {TEXT("KabirBack"), {-182, 75, 128}, {0, 0, 114}, 44},
                                  {TEXT("Intersection"), {-2090, 7150, 150}, {-910, 6940, 266}, 72},
                                  {TEXT("MarketStreet"), {-2940, 7468, 114}, {-2260, 6645, 136}, 65},
                                  {TEXT("FortWalkway"), {-3420, 7870, 84}, {-2920, 8040, 78}, 66}};
    if (Frame >= UE_ARRAY_COUNT(Views) * 85)
    {
        FPlatformMisc::RequestExit(false);
        return;
    }
    const auto& Shot = Views[Frame / 85];
    const bool Close = Frame < 255;
    Facing = Yaw = 0.;
    Locomotion(FVector::ZeroVector, false, false, 1. / 30.);
    Hero->SetVisibility(Close, true);
    Lens->SetFieldOfView(Shot.Fov);
    Lens->SetRelativeLocationAndRotation(Shot.Eye + (Close ? Position : FVector::ZeroVector),
                                         (Shot.Aim - Shot.Eye).Rotation());
    if (Frame == 66)
        FScreenshotRequest::RequestScreenshot(TEXT("Blink"), false, false);
    if (Frame++ % 85 == 83)
        FScreenshotRequest::RequestScreenshot(Shot.Name, false, false);
}

void AMumbaiPawn::Tick(float DeltaSeconds)
{
    Super::Tick(DeltaSeconds);
    auto* PC = Cast<APlayerController>(GetController());
    if (!Ready || !PC)
        return;
    const double Dt = bMotionCapture ? 1. / 30 : bCapture ? 1. / 60 : FMath::Min(.075, double(DeltaSeconds));
    auto Key = [PC](FKey K) { return PC->IsInputKeyDown(K); };
    auto Tap = [PC](FKey K) { return PC->WasInputKeyJustPressed(K); };
    if (bDetailCapture)
    {
        CaptureDetails();
        return;
    }
    DesiredZoom =
        FMath::Clamp(DesiredZoom + .2 * (Tap(EKeys::MouseScrollUp) - Tap(EKeys::MouseScrollDown)), 0., 1.);
    if (bPoseCapture)
    {
        ++Frame;
        if (Frame == 1)
        {
            Position = FVector(-3100, 7961, 0);
            Position.Z = Floor = Height(Position);
            Yaw = Facing = 0.;
        }
        if (Frame == 90)
        {
            Arrive(0);
            Facing = Yaw = 0.;
        }
        if (Frame == 140)
            Animator->Motion.WaveTime = 0.;
        Locomotion(FVector::ZeroVector, false, false, 1. / 30);
        const bool Curb = Frame < 90;
        const FVector Eye = Position + (Curb ? FVector(-151, -74, 37) : FVector(284, -37, 138));
        Lens->SetFieldOfView(Curb ? 48. : 53.);
        Lens->SetRelativeLocationAndRotation(Eye, (Position + FVector(0, 0, Curb ? 34. : 119.) - Eye).Rotation());
        if (Frame == 86)
        {
            const double L = Skin->GetSocketLocation(TEXT("LeftFoot")).Z;
            const double R = Skin->GetSocketLocation(TEXT("RightFoot")).Z;
            UE_LOG(LogTemp, Display, TEXT("Curb check ankle heights %.2f %.2f"), L, R);
            FScreenshotRequest::RequestScreenshot(TEXT("Curb"), false, false);
            if (!FMath::IsNearlyEqual(R - L, 20., 3.))
                FPlatformMisc::RequestExitWithStatus(false, 1);
        }
        if (Frame == 149 || Frame == 162 || Frame == 174 || Frame == 187 || Frame == 197)
            FScreenshotRequest::RequestScreenshot(FString::Printf(TEXT("Wave%d"), Frame), false, false);
        if (Frame == 205)
            FPlatformMisc::RequestExit(false);
        return;
    }
    if (bVehicleCapture)
    {
        struct FShot
        {
            const TCHAR* Name;
            FVector Eye, Aim;
            double Fov;
        };
        static const FShot Fleet[] = {
            {TEXT("Premier"), {-3185, 7563, 121}, {-2788, 7855, 84}, 55},
            {TEXT("Rickshaw"), {-2920, 6898, 104}, {-2600, 6554, 95}, 57},
            {TEXT("BEST"), {-2664, 7090, 146}, {-1910, 6566, 155}, 60},
            {TEXT("BusFront"), {-789, 7010, 124}, {-1310, 6566, 154}, 62},
            {TEXT("TaxiFront"), {-2290, 7576, 111}, {-2680, 7855, 82}, 56},
        };
        if (Frame >= UE_ARRAY_COUNT(Fleet) * 80)
        {
            FPlatformMisc::RequestExit(false);
            return;
        }
        const auto& Shot = Fleet[Frame / 80];
        Hero->SetVisibility(false, true);
        Lens->SetFieldOfView(Shot.Fov);
        Lens->SetRelativeLocationAndRotation(Shot.Eye, (Shot.Aim - Shot.Eye).Rotation());
        if (Frame++ % 80 == 78)
            FScreenshotRequest::RequestScreenshot(Shot.Name, false, false);
        return;
    }
    if (Tap(EKeys::One) || Tap(EKeys::R))
        Arrive(0);
    if (Tap(EKeys::Two))
        Arrive(1);
    if (Tap(EKeys::Three))
        Arrive(2);
    if (Tap(EKeys::Four))
        Arrive(3);
    if (bCapture)
    {
        ++Frame;
        if (Frame % 180 == 1 && Frame < 720)
            Arrive(Frame / 180);
        if (Frame % 180 == 115)
            FScreenshotRequest::RequestScreenshot(Shots[District], false, false);
        if (Frame == 220 || Frame == 580)
            FScreenshotRequest::RequestScreenshot(Frame == 220 ? TEXT("BeachStride") : TEXT("PlazaStride"), false,
                                                  false);
        if (Frame == 158)
            FScreenshotRequest::RequestScreenshot(TEXT("FortWalk"), false, false);
        if (Frame % 180 == 179)
        {
            const double Distance = FVector::Dist2D(Spawn[District], Position);
            UE_LOG(LogTemp, Display, TEXT("Mumbai walk check %s %.1f cm"), Names[District], Distance);
            if (Distance < 100)
                FPlatformMisc::RequestExitWithStatus(false, 1);
        }
        if (Frame == 720)
            FPlatformMisc::RequestExit(false);
    }
    float DX, DY;
    PC->GetInputMouseDelta(DX, DY);
    if (Key(EKeys::LeftMouseButton))
    {
        Yaw += DX * .22;
        Pitch = FMath::Clamp(Pitch + DY * .2, -68., 12.);
    }
    Yaw += (Key(EKeys::Right) - Key(EKeys::Left)) * Dt * 88;
    const FVector F = FRotator(0, Yaw, 0).Vector();
    const bool Forward = Key(EKeys::W) || (bCapture && Frame % 180 >= 120);
    FVector Direction =
        (F * (Forward - Key(EKeys::S)) + FVector(-F.Y, F.X, 0) * (Key(EKeys::D) - Key(EKeys::A))).GetSafeNormal();
    bool Sprint = Key(EKeys::LeftShift), Jump = Tap(EKeys::SpaceBar);
    if (bMotionCapture)
    {
        ++Frame;
        if (Frame == 1)
            Arrive(0);
        Direction = (Frame >= 75 && Frame < 220) ? FVector::ForwardVector : FVector::ZeroVector;
        if (Frame >= 211 && Frame < 246)
            Direction = FVector(0, -1, 0);
        Sprint = Frame >= 118 && Frame < 201;
        Jump = Frame == 154 || Frame == 270;
        if (Frame >= 46 && Frame < 421)
            FScreenshotRequest::RequestScreenshot(FPaths::ProjectSavedDir() /
                                                      FString::Printf(TEXT("Motion/Kabir%04d.png"), Frame - 46),
                                                  false, false);
        if (Frame == 422)
            FPlatformMisc::RequestExit(false);
    }
    auto& Motion = Animator->Motion;
    if ((Tap(EKeys::E) || (bMotionCapture && Frame == 335)) && Motion.WaveTime > 2.29 && Speed < 10. &&
        Position.Z <= Floor + .1)
        Motion.WaveTime = 0.;
    if ((Jump || !Direction.IsNearlyZero()) && Motion.WaveTime < 1.68)
    {
        // Mirror the current ease-in weight onto the release curve so a
        // cancelled greeting never pops to the fully raised position.
        Motion.WaveTime = 2.29 - .61 * FMath::Min(1., Motion.WaveTime / .52);
    }
    Locomotion(Direction, Sprint, Jump, Dt);
    const int Id = Position.Y >= -1300 ? 0 : FMath::Abs(Position.X) <= 1100 ? 2 : Position.X < 0 ? 1 : 3;
    if (Id != District)
    {
        District = Id;
        LightCoast(Id == 1);
    }
    UpdateBridge(Dt);
    UpdateResidents(Dt);
    Camera(Dt);
    if (bMotionCapture && Frame > 301)
    {
        const double Blend = FMath::SmoothStep(301., 353., double(Frame));
        const FRotator View(Pitch, Yaw + Blend * 100., 0);
        Lens->SetFieldOfView(80.6 - 30. * Blend);
        Lens->SetRelativeLocationAndRotation(
            Position + FVector(0, 0, 137. - 22. * Blend) - View.Vector() * (407. - 81. * Blend), View);
    }
}

void AMumbaiPawn::UpdateBridge(double Dt)
{
    // Lane distances and stopping gaps mirror bridge-traffic.js in centimetres.
    for (auto& Car : Traffic)
    {
        const float Dir = FMath::Sign(Car.Cruise);
        float Gap = 10000;
        auto Consider = [&](double Lane, double Along) {
            const float Ahead = (Along - Car.Along) * Dir;
            if (FMath::Abs(Lane - Car.Lane) < 230 && Ahead > 0)
                Gap = FMath::Min(Gap, Ahead);
        };
        Consider(Position.X, Position.Y);
        for (const auto& Other : Traffic)
            Consider(Other.Lane, Other.Along);
        const float Desired = FMath::Clamp(.9f * (Gap - 700), 0.f, FMath::Abs(Car.Cruise));
        Car.Speed = FMath::FInterpConstantTo(Car.Speed, Desired, float(Dt), Desired < Car.Speed ? 900.f : 260.f);
        const double Travel = FMath::Min(float(Car.Speed * Dt), FMath::Max(0.f, Gap - 345));
        Car.Along += Dir * Travel;
        if (Car.WheelRadius > 0.)
            Car.Roll = FMath::Fmod(Car.Roll + Travel / Car.WheelRadius, 2. * UE_DOUBLE_PI);
        const bool End = Dir < 0 ? Car.Along < -79900 : Car.Along > -1400;
        if (End)
        {
            Car.Along = Dir < 0 ? -79900 : -1400;
            const bool Near = FVector::Dist2D(Position, FVector(Car.Lane, Car.Along, 0)) < 5500;
            const bool Occupied = Traffic.ContainsByPredicate([&](const FCar& Other) {
                return Other.Lane == -Car.Lane && FMath::Abs(Other.Along - Car.Along) < 1400;
            });
            if (!Near && !Occupied)
            {
                Car.Lane *= -1;
                Car.Cruise *= -1;
            }
            Car.Speed = 0;
        }
        FVector Center(Car.Lane, Car.Along, 0);
        const bool Visible = FVector::Dist2D(Position, Center) < 18500;
        if (Car.Mesh->IsVisible() != Visible)
            Car.Mesh->SetVisibility(Visible, true);
        if (!Visible)
            continue;
        const FVector Axis(0, 130 * FMath::Sign(Car.Cruise), 0);
        const double Front = Height(Center + Axis), Back = Height(Center - Axis);
        Center.Z = (Front + Back) * .5 + 1.5;
        Car.Mesh->SetRelativeLocationAndRotation(Center, (2 * Axis + FVector(0, 0, Front - Back)).Rotation());
        for (auto* Wheel : Car.Wheels)
            Wheel->SetRelativeRotation(FQuat(FVector::RightVector, Car.Roll));
    }
}

void AMumbaiHUD::DrawHUD()
{
    Super::DrawHUD();
    const auto* P = Cast<AMumbaiPawn>(GetOwningPlayerController()->GetPawn());
    if (!Canvas || !P || FParse::Param(FCommandLine::Get(), TEXT("MumbaiVehicles")) ||
        FParse::Param(FCommandLine::Get(), TEXT("MumbaiPoses")) ||
        FParse::Param(FCommandLine::Get(), TEXT("MumbaiDetail")))
        return;
    const float U = FMath::Min(Canvas->SizeX / 1600.f, Canvas->SizeY / 900.f);
    const FLinearColor Gold(1, .65f, .22f), Paper(1, .96f, .88f), Ink(.018f, .022f, .027f, .83f);
    auto Text = [&](FString S, float X, float Y, float Size, FLinearColor C) {
        float W, H;
        auto* Font = GEngine->GetLargeFont();
        GetTextSize(S, W, H, Font);
        DrawText(S, C, X * U, Y * U, Font, U * Size / FMath::Max(1.f, H));
    };
    if (!P->Ready)
    {
        Text(TEXT("Mumbai data missing. Run Unreal/Play.cmd to rebuild."), 30, 30, 26, Gold);
        return;
    }
    DrawRect(Ink, 36 * U, 36 * U, 331 * U, 86 * U);
    DrawRect(Gold, 36 * U, 36 * U, 4 * U, 86 * U);
    Text(TEXT("D U N I Y A    /    M U M B A I"), 55, 48, 16, Gold);
    Text(Names[P->District], 54, 74, 26, Paper);
    const float Y = Canvas->SizeY / U - 67;
    DrawRect(Ink, 36 * U, Y * U, 593 * U, 38 * U);
    Text(TEXT("1   Fort       2   Chowpatty       3   Sea Link       4   Gateway of India"), 54, Y + 9, 18, Paper);
}
