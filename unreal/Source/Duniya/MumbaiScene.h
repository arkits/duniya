#pragma once

#include "Components/SceneComponent.h"
#include "GameFramework/Actor.h"

namespace Mumbai
{
template <class T = USceneComponent> T* Part(USceneComponent* Parent, FVector Position = FVector::ZeroVector)
{
    T* Child = NewObject<T>(Parent->GetOwner());
    Child->SetupAttachment(Parent);
    Child->SetRelativeLocation(Position);
    Child->RegisterComponent();
    return Child;
}
} // namespace Mumbai
