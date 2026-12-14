#include "Mumbai.h"
#include "MumbaiScene.h"
#include "Components/InstancedStaticMeshComponent.h"
#include "Engine/StaticMesh.h"
#include "Engine/Texture2D.h"
#include "Materials/MaterialInstanceDynamic.h"

bool AMumbaiPawn::ReadResidents(FArchive& Reader)
{
    auto* Master = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/Mumbai/M_Resident.M_Resident"));
    if (!Master)
        return false;
    FRandomStream Seed(7431);
    UTexture2D* Motion[2]{};
    TArray64<uint8> Pixels;
    Pixels.SetNumUninitialized(128 * 128 * 12 * 4 * sizeof(float));
    for (auto*& Atlas : Motion)
    {
        Reader.Serialize(Pixels.GetData(), Pixels.Num());
        if (Reader.IsError())
            return false;
        Atlas = UTexture2D::CreateTransient(128, 128 * 12, PF_A32B32G32R32F, NAME_None, Pixels);
        if (!Atlas)
            return false;
        Atlas->SRGB = false;
        Atlas->Filter = TF_Nearest;
        Atlas->UpdateResource();
    }
    int32 Total = 0;
    for (int32 Slot = 0; Slot < 10; ++Slot)
    {
        int32 Texture, Count;
        Reader << Texture << Count;
        if (Reader.IsError() || !Images.IsValidIndex(Texture) || Count < 0 || Count > 2048)
            return false;
        const FString Name = FString::Printf(TEXT("Resident%d"), Slot);
        const FString Path =
            TEXT("/Game/Mumbai/Residents/") + Name + TEXT("/StaticMeshes/") + Name + TEXT(".") + Name;
        auto* Model = LoadObject<UStaticMesh>(nullptr, *Path);
        if (!Model || Model->GetNumTexCoords(0) < 4)
        {
            UE_LOG(LogTemp, Error, TEXT("Resident pose %d is missing mesh or motion coordinates"), Slot);
            return false;
        }
        auto* Group = Mumbai::Part<UInstancedStaticMeshComponent>(RootComponent);
        Group->SetCollisionEnabled(ECollisionEnabled::NoCollision);
        Group->SetStaticMesh(Model);
        Group->SetNumCustomDataFloats(4);
        Group->SetCullDistances(7800, 9000);
        Group->PreAllocateInstancesMemory(Count);
        auto* Cloth = UMaterialInstanceDynamic::Create(Master, this);
        Cloth->SetTextureParameterValue(TEXT("Albedo"), Images[Texture]);
        Cloth->SetTextureParameterValue(TEXT("Motion"), Motion[Slot / 5]);
        Cloth->SetScalarParameterValue(TEXT("PoseIndex"), Slot % 5);
        Group->SetMaterial(0, Cloth);
        for (int32 I = 0; I < Count; ++I)
        {
            float X, Y, Z, PoseYaw, WidthScale, Scale, R, G, B;
            Reader << X << Y << Z << PoseYaw << WidthScale << Scale << R << G << B;
            if (Reader.IsError())
                return false;
            const FVector Origin(X, Y, Z), Size(WidthScale, Scale, Scale);
            int32 Index = Group->AddInstance(FTransform(FRotator(0, PoseYaw, 0), Origin, Size));
            const float Phase = Seed.FRand();
            const float Data[] = {R, G, B, Phase};
            for (int32 C = 0; C < 4; ++C)
                Group->SetCustomDataValue(Index, C, Data[C]);
            if (Slot % 5 == 4)
                Walkers.Add({Group, Index, Origin, Origin, Size, PoseYaw, Phase});
            else
                StandingResidents.Add(Origin);
        }
        Group->MarkRenderStateDirty();
        Total += Count;
    }
    UE_LOG(LogTemp, Display, TEXT("Mumbai residents: %d instances in 10 poses, %d walkers"), Total, Walkers.Num());
    return true;
}

void AMumbaiPawn::UpdateResidents(double Dt)
{
    // Each walking mesh shares eight stride keys. Advance by the distance
    // travelled so pausing for Kabir also pauses the steps.
    UInstancedStaticMeshComponent* Changed = nullptr;
    for (auto& W : Walkers)
    {
        if (FVector::DistSquared2D(Position, W.Location) > FMath::Square(7600.))
            continue;
        if (Changed && Changed != W.Group)
            Changed->MarkRenderStateDirty();
        Changed = W.Group;
        const double Step = 118. * W.Scale.Z * Dt;
        const FVector Forward = FRotator(0, W.Yaw + 90., 0).Vector();
        FVector Next = W.Location + Forward * Step;
        const int32 FloorZ = Height(Next);
        const auto Approaching = [&](const FVector& Other) {
            const double D = FVector::DistSquared2D(Next, Other);
            return D < FMath::Square(67.) && D < FVector::DistSquared2D(W.Location, Other);
        };
        if (W.RemainingTurn > 0)
        {
            const double Angle = FMath::Min(W.RemainingTurn, 290. * Dt);
            W.Yaw = FMath::UnwindDegrees(W.Yaw + Angle);
            W.RemainingTurn -= Angle;
        }
        else if (FloorZ == MIN_int16 || FMath::Abs(FloorZ - W.Location.Z) > 21 ||
                 FVector::DistSquared2D(Next, W.Origin) > FMath::Square(560.) ||
                 StandingResidents.ContainsByPredicate(Approaching) ||
                 Walkers.ContainsByPredicate(
                     [&](const FWalker& Other) { return &Other != &W && Approaching(Other.Location); }))
        {
            const FVector Back = W.Location - Forward * 25.;
            if (FMath::Abs(Height(Back) - W.Location.Z) <= 21 &&
                !StandingResidents.ContainsByPredicate(
                    [&](const FVector& P) { return FVector::DistSquared2D(Back, P) < FMath::Square(54.); }))
                W.RemainingTurn = 180.;
        }
        else if (FVector::DistSquared2D(Next, Position) > FMath::Square(82.) ||
                 FVector::DistSquared2D(Next, Position) > FVector::DistSquared2D(W.Location, Position))
        {
            Next.Z = FloorZ + .6;
            W.Location = Next;
            W.Phase = FMath::Frac(W.Phase + Step / (139. * W.Scale.Z));
        }
        W.Group->UpdateInstanceTransform(W.Index, FTransform(FRotator(0, W.Yaw, 0), W.Location, W.Scale), false,
                                         false);
        W.Group->SetCustomDataValue(W.Index, 3, W.Phase);
    }
    if (Changed)
        Changed->MarkRenderStateDirty();
}
