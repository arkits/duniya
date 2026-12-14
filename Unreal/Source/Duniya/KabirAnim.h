#pragma once

#include "CoreMinimal.h"
#include "Animation/AnimInstance.h"
#include "KabirAnim.generated.h"

// The pawn owns the simulation clock. Only this snapshot crosses to animation workers.
struct FKabirMotion
{
    double Time = 0, Cycle = 0, Move = 0, Run = 0;
    double Turn = 0, Lean = 0, Look = 0, Air = 0, Tuck = 0, Compress = 0, Lead = 1;
    double WaveTime = 3., Wave = 0.;
    double Support[2]{}, Slope[2]{};
};

UCLASS(Transient)
class UKabirAnim : public UAnimInstance
{
    GENERATED_BODY()
  public:
    FKabirMotion Motion;
    UPROPERTY(Transient) TArray<TObjectPtr<UAnimSequence>> Sequences;
    virtual FAnimInstanceProxy* CreateAnimInstanceProxy() override;
    virtual void DestroyAnimInstanceProxy(FAnimInstanceProxy* Proxy) override;
};
