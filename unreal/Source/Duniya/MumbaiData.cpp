#include "Mumbai.h"
#include "MumbaiScene.h"
#include "Components/InstancedStaticMeshComponent.h"
#include "Engine/StaticMesh.h"
#include "Components/PointLightComponent.h"
#include "Engine/Texture2D.h"
#include "ImageUtils.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "Misc/FileHelper.h"
#include "ProceduralMeshComponent.h"
#include "Serialization/MemoryReader.h"

namespace
{
// Packed little-endian vertex record from Tools/export-mumbai.mjs.
struct FCityVertex
{
    float X, Y, Z, U, V;
    uint8 NX, NY, NZ, Metal, R, G, B, A;
};
static_assert(sizeof(FCityVertex) == 28);
} // namespace

bool AMumbaiPawn::LoadMumbai()
{
    auto* Surface = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/Mumbai/M_Surface.M_Surface"));
    auto* Road = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/Mumbai/M_Road.M_Road"));
    auto* Beach = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/Mumbai/M_Beach.M_Beach"));
    auto* Coachwork = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/Mumbai/M_Coachwork.M_Coachwork"));
    auto* Glass = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/Mumbai/M_Glass.M_Glass"));
    TArray<uint8> Bytes;
    if (!Surface || !Road || !Beach || !Coachwork || !Glass ||
        !FFileHelper::LoadFileToArray(Bytes, *(FPaths::ProjectContentDir() / TEXT("MumbaiData/Mumbai.bin"))))
        return false;
    FMemoryReader Reader(Bytes);
    int32 Version = 0, NumTextures = 0, Sections = 0;
    Reader << Version << NumTextures;
    if (Version != 0x4d554d39 || NumTextures < 1 || NumTextures > 512)
        return false;
    for (int I = 0; I < NumTextures; ++I)
    {
        int32 Size = 0;
        Reader << Size;
        if (Size <= 0 || Size > Reader.TotalSize() - Reader.Tell())
            return false;
        UTexture2D* Tex =
            FImageUtils::ImportBufferAsTexture2D(TArrayView64<const uint8>(Bytes.GetData() + Reader.Tell(), Size));
        if (!Tex)
            return false;
        Images.Add(Tex);
        Reader.Seek(Reader.Tell() + Size);
    }
    for (int32& Index : Detail)
    {
        Reader << Index;
        if (!Images.IsValidIndex(Index))
            return false;
    }
    int32 TreeCount = 0;
    Reader << TreeCount;
    auto* Leaves = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/Mumbai/M_Canopy.M_Canopy"));
    if (!Leaves || TreeCount < 0 || TreeCount > 256)
        return false;
    UInstancedStaticMeshComponent* Trees[3]{};
    for (int I = 0; I < 3; ++I)
    {
        const FString Name = FString::Printf(TEXT("RainTree%d"), I);
        const FString Path =
            TEXT("/Game/Mumbai/Canopy/") + Name + TEXT("/StaticMeshes/") + Name + TEXT(".") + Name;
        auto* Model = LoadObject<UStaticMesh>(nullptr, *Path);
        if (!Model || Model->GetNumTexCoords(0) < 4)
            return false;
        Trees[I] = Mumbai::Part<UInstancedStaticMeshComponent>(RootComponent);
        Trees[I]->SetCollisionEnabled(ECollisionEnabled::NoCollision);
        Trees[I]->SetStaticMesh(Model);
        Trees[I]->SetMaterial(0, Leaves);
    }
    FRandomStream Growth(8842);
    for (int I = 0; I < TreeCount; I++)
    {
        float X, Y, Size;
        Reader << X << Y << Size;
        if (Reader.IsError() || !FMath::IsFinite(Size) || Size <= 0 || Size > 3)
            return false;
        const FVector Scale(Size, Size * Growth.FRandRange(.89f, 1.06f), Size * Growth.FRandRange(.97f, 1.09f));
        Trees[(I + I / 3) % 3]->AddInstance(
            FTransform(FRotator(0, Growth.FRandRange(0.f, 360.f), 0), FVector(X, Y, 11), Scale));
    }
    UE_LOG(LogTemp, Display, TEXT("Mumbai canopy: %d street trees"), TreeCount);
    int32 Lights = 0;
    Reader << Lights;
    if (Lights < 0 || Lights > 128)
        return false;
    for (int32 I = 0; I < Lights; ++I)
    {
        float X, Y, Z, Radius, R, G, B;
        Reader << X << Y << Z << Radius << R << G << B;
        auto* Lamp = Mumbai::Part<UPointLightComponent>(RootComponent, FVector(X, Y, Z));
        Lamp->SetCastShadows(Z > 600);
        if (Z > 600)
            Lamp->SetCastRaytracedShadows(ECastRayTracedShadow::Enabled);
        Lamp->ContactShadowLength = .03f;
        Lamp->SetIntensityUnits(ELightUnits::Candelas);
        Lamp->SetIntensity(Z > 600 ? 76.f : Z < 160 ? 2.2f : 16.f);
        Lamp->SetSourceRadius(Z > 600 ? 24.f : 12.f);
        Lamp->SetLightColor(FLinearColor(R, G * .90f, B * .78f), false);
        Lamp->SetAttenuationRadius(Radius);
        Lamp->SetVolumetricScatteringIntensity(.33f);
        Lamp->SetVisibility(false);
        Promenade.Add(Lamp);
    }
    if (!ReadResidents(Reader))
        return false;
    int32 Cars = 0;
    Reader << Cars;
    if (Cars < 0 || Cars > 128)
        return false;
    Traffic.SetNum(Cars);
    for (auto& Car : Traffic)
    {
        Reader << Car.Model << Car.Lane << Car.Along << Car.Cruise;
        Car.Mesh = Mumbai::Part(RootComponent);
        Car.Speed = FMath::Abs(Car.Cruise);
    }
    Reader << Sections;
    if (Sections <= 0 || Sections > 4096)
        return false;
    int64 Triangles = 0;
    for (int I = 0; I < Sections; ++I)
    {
        int32 Texture = -1, Count = 0, Indices = 0, Shadow = 0, Model = 0;
        float Emission = 0, Roughness = 0, Metal = 0, Kind = 0;
        Reader << Texture << Count << Indices << Shadow << Model << Emission << Roughness << Metal << Kind;
        if (Count < 0 || Count > 2000000 || Indices < 0 || Indices % 3 || Texture >= NumTextures ||
            int64(Count) * 28 + int64(Indices) * 4 > Reader.TotalSize() - Reader.Tell())
            return false;
        FProcMeshSection Section;
        Section.ProcVertexBuffer.SetNumUninitialized(Count);
        Section.ProcIndexBuffer.SetNumUninitialized(Indices);
        Section.bEnableCollision = false;
        Section.SectionLocalBox.Init();
        for (auto& V : Section.ProcVertexBuffer)
        {
            FCityVertex Data;
            Reader.Serialize(&Data, sizeof(Data));
            V.Position = FVector(Data.X, Data.Y, Data.Z);
            V.Normal = FVector(Data.NX - 127.5, Data.NY - 127.5, Data.NZ - 127.5).GetSafeNormal();
            V.UV0 = FVector2D(Data.U, Data.V);
            V.UV1 = FVector2D(Data.Metal / 255., Data.A / 255.);
            // Project dust before moving the car so it travels with the panels.
            V.UV2 = FVector2D(Data.X + .712 * Data.Y, Data.Z) * .01;
            V.UV3 = FVector2D(Data.X, Data.Y) * .01;
            V.Color = FColor(Data.R, Data.G, Data.B, Data.A);
            const FVector Axis = FMath::Abs(V.Normal.Z) > .9 ? FVector::RightVector : FVector::UpVector;
            V.Tangent = FProcMeshTangent(Axis.Cross(V.Normal).GetSafeNormal(), false);
            Section.SectionLocalBox += V.Position;
        }
        Reader.Serialize(Section.ProcIndexBuffer.GetData(), int64(Indices) * 4);
        for (uint32 Id : Section.ProcIndexBuffer)
            if (Id >= uint32(Count))
                return false;
        if (Count == 0 || Indices == 0)
            continue;
        UMaterialInterface* ParentMaterial = Surface;
        if (Kind == 1 || Kind == 6)
            ParentMaterial = Road;
        else if (Kind == 2)
            ParentMaterial = Beach;
        else if (Kind == 5 || Kind == 13 || Kind == 14 || Kind == 16)
            ParentMaterial = Coachwork;
        else if (Kind == 11)
            ParentMaterial = Glass;
        auto* Mat = UMaterialInstanceDynamic::Create(ParentMaterial, this);
        if (Texture >= 0)
            Mat->SetTextureParameterValue(TEXT("Albedo"), Images[Texture]);
        Mat->SetTextureParameterValue(TEXT("Asphalt"), Images[Detail[0]]);
        Mat->SetTextureParameterValue(TEXT("Patina"), Images[Detail[1]]);
        Mat->SetTextureParameterValue(TEXT("Patches"), Images[Detail[2]]);
        if (Kind == 2 || Kind == 3)
            Mat->SetTextureParameterValue(TEXT("Relief"), Images[Detail[Kind == 2 ? 3 : 4]]);
        if ((Kind == 10 || Kind == 20) && Texture >= 0)
            Mat->SetTextureParameterValue(TEXT("Relief"), Images[Texture]);
        const bool Wheel = Kind == 16;
        Mat->SetScalarParameterValue(TEXT("SurfaceId"), Wheel ? 14 : Kind);
        FVector Pivot = FVector::ZeroVector;
        if (Wheel)
        {
            Pivot = Section.SectionLocalBox.GetCenter();
            for (auto& V : Section.ProcVertexBuffer)
                V.Position -= Pivot;
            Section.SectionLocalBox = Section.SectionLocalBox.ShiftBy(-Pivot);
        }
        Mat->SetScalarParameterValue(TEXT("Metal"), Metal);
        Mat->SetScalarParameterValue(TEXT("Emission"), Emission);
        Mat->SetScalarParameterValue(TEXT("Roughness"), Roughness);
        auto Add = [&](USceneComponent* Parent) {
            auto* Mesh = Mumbai::Part<UProceduralMeshComponent>(Parent);
            Mesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);
            Mesh->SetCastShadow(Shadow != 0 && Kind != 11);
            Mesh->SetMaterial(0, Mat);
            Mesh->SetProcMeshSection(0, Section);
            Mesh->SetRelativeLocation(Pivot);
            return Mesh;
        };
        if (Model == 0)
            Add(RootComponent);
        else
            for (auto& Car : Traffic)
                if (Car.Model == Model)
                {
                    auto* Part = Add(Car.Mesh);
                    if (Wheel)
                    {
                        Car.Wheels.Add(Part);
                        Car.WheelRadius = Section.SectionLocalBox.GetExtent().Z;
                    }
                }
        Triangles += Indices / 3;
    }
    Reader << Width << Rows;
    if (Width != 4313 || Rows != 2113 || Reader.TotalSize() - Reader.Tell() != int64(Width) * Rows * 2 + 64)
        return false;
    Ground.SetNumUninitialized(Width * Rows);
    Reader.Serialize(Ground.GetData(), Ground.Num() * 2);
    for (int I = 0; I < 4; I++)
    {
        float X = 0, Y = 0, Z = 0;
        Reader << X << Y << Z << Heading[I];
        Spawn[I] = FVector(X, Y, Z);
        if (Height(Spawn[I]) != Z)
            return false;
    }
    UE_LOG(LogTemp, Display, TEXT("Mumbai loaded: %d batches, %lld triangles, %d textures, four valid arrivals"),
           Sections, Triangles, NumTextures);
    return !Reader.IsError();
}

int32 AMumbaiPawn::Height(FVector P) const
{
    const int32 H = GridValue(P);
    return H < -31000 ? MIN_int16 : H;
}

int32 AMumbaiPawn::GridValue(FVector P) const
{
    const int32 Col = FMath::RoundToInt((P.Y + 85000) / 25);
    const int32 Row = FMath::RoundToInt((26400 - P.X) / 25);
    return Col >= 0 && Col < Width && Row >= 0 && Row < Rows ? Ground[Row * Width + Col] : MIN_int16;
}
