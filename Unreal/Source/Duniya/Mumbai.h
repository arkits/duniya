#pragma once
#include "CoreMinimal.h"
#include "GameFramework/GameModeBase.h"
#include "GameFramework/Pawn.h"
#include "GameFramework/HUD.h"
#include "Mumbai.generated.h"

class UCameraComponent;
class UDirectionalLightComponent;
class USkyLightComponent;
class USkyAtmosphereComponent;
class UPointLightComponent;
class UExponentialHeightFogComponent;
class UAnimSequence;

UCLASS()
class AMumbaiMode : public AGameModeBase
{
    GENERATED_BODY()
  public:
    AMumbaiMode();
};

UCLASS()
class AMumbaiHUD : public AHUD
{
    GENERATED_BODY()
  public:
    virtual void DrawHUD() override;
};

UCLASS()
class AMumbaiPawn : public APawn
{
    GENERATED_BODY()
  public:
    AMumbaiPawn();
    virtual void BeginPlay() override;
    virtual void Tick(float DeltaSeconds) override;
    int32 District = 0;
    bool Ready = false;
    double Speed = 0;

  private:
    bool LoadMumbai();
    void Arrive(int32 Id);
    void LightCoast(bool Evening);
    void BuildKabir();
    void Move(FVector Delta);
    void Locomotion(FVector Direction, bool Sprint, bool Jump, double Dt);
    int32 Height(FVector P) const;
    int32 GridValue(FVector P) const;
    void Camera(double Dt = 0.);
    void CaptureDetails();
    double Zoom = 0., DesiredZoom = 0.;
    double CameraDistance = 407., CameraHeight = 0., RoofLift = 0., CameraOrbit = 0.;
    void UpdateBridge(double Dt);
    bool ReadResidents(FArchive& Reader);
    void UpdateResidents(double Dt);

    struct FWalker
    {
        class UInstancedStaticMeshComponent* Group;
        int32 Index;
        FVector Origin, Location, Scale;
        double Yaw, Phase;
        double RemainingTurn = 0;
    };
    TArray<FWalker> Walkers;
    TArray<FVector> StandingResidents;

    struct FCar
    {
        USceneComponent* Mesh = nullptr;
        TArray<USceneComponent*> Wheels;
        double WheelRadius = 0., Roll = 0.;
        int32 Model = 0;
        float Lane = 0, Along = 0, Cruise = 0, Speed = 0;
    };
    TArray<FCar> Traffic;

    USceneComponent* Hero = nullptr;
    USkeletalMeshComponent* Skin = nullptr;
    UPROPERTY() TObjectPtr<class UMaterialInstanceDynamic> SkinMaterial;
    UCameraComponent* Lens = nullptr;
    UDirectionalLightComponent* Sun = nullptr;
    UDirectionalLightComponent* StreetBounce = nullptr;
    USkyLightComponent* Sky = nullptr;
    USkyAtmosphereComponent* Atmosphere = nullptr;
    TArray<UPointLightComponent*> Promenade;
    int32 Detail[5]{};
    UExponentialHeightFogComponent* Haze = nullptr;
    UPROPERTY() TObjectPtr<class UKabirAnim> Animator;
    UPROPERTY() TArray<TObjectPtr<UTexture2D>> Images;
    TArray<int16> Ground;
    int32 Width = 0, Rows = 0;
    FVector Spawn[4], Position, Velocity = FVector::ZeroVector;
    double Anticipation = 0, Landing = 0, Impact = 0;
    float Heading[4]{};
    double Yaw = 0, Pitch = -8, Facing = 0, Floor = 0, Vertical = 0;
    bool bCapture = false;
    bool bMotionCapture = false;
    bool bVehicleCapture = false;
    bool bPoseCapture = false;
    bool bDetailCapture = false;
    int32 Frame = 0;
};
