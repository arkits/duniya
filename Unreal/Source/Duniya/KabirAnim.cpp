#include "KabirAnim.h"
#include "Animation/AnimInstanceProxy.h"
#include "Animation/AnimationPoseData.h"
#include "Animation/AnimSequence.h"

namespace
{
struct FKabirProxy : public FAnimInstanceProxy
{
    explicit FKabirProxy(UAnimInstance* Instance) : FAnimInstanceProxy(Instance)
    {
    }
    FKabirMotion State;
    UAnimSequence* Clips[3]{};

    virtual void PreUpdate(UAnimInstance* Instance, float Dt) override
    {
        FAnimInstanceProxy::PreUpdate(Instance, Dt);
        const auto* Anim = CastChecked<UKabirAnim>(Instance);
        State = Anim->Motion;
        for (int I = 0; I < 3; ++I)
            Clips[I] = Anim->Sequences.IsValidIndex(I) ? Anim->Sequences[I].Get() : nullptr;
    }

    virtual bool Evaluate(FPoseContext& Output) override
    {
        Output.ResetToRefPose();
        if (!Clips[0] || !Clips[1] || !Clips[2])
            return true;

        auto Sample = [](FPoseContext& Dest, UAnimSequence* Clip, double Time) {
            FAnimationPoseData Data(Dest);
            Clip->GetAnimationPose(Data, FAnimExtractContext(Time, false, {}, true));
        };
        auto& Pose = Output.Pose;
        const auto& Bones = Pose.GetBoneContainer();
        auto Find = [&](FName Name) {
            const int32 Id = Bones.GetReferenceSkeleton().FindBoneIndex(Name);
            return Id == INDEX_NONE ? FCompactPoseBoneIndex(INDEX_NONE)
                                    : Bones.MakeCompactPoseIndex(FMeshPoseBoneIndex(Id));
        };
        const auto Hips = Find(TEXT("Hips"));
        const auto& S = State;
        Sample(Output, Clips[0], FMath::Fmod(S.Time, double(Clips[0]->GetPlayLength())));
        if (S.Move > .0001)
        {
            FPoseContext Walk(Output), Run(Output);
            Sample(Walk, Clips[1], S.Cycle * Clips[1]->GetPlayLength());
            Sample(Run, Clips[2], S.Cycle * Clips[2]->GetPlayLength());
            for (const auto Bone : Pose.ForEachBoneIndex())
            {
                FTransform Gait;
                Gait.Blend(Walk.Pose[Bone], Run.Pose[Bone], S.Run);
                // The retargeted walk is centred 12 cm behind the idle and run.
                if (Bone == Hips)
                    Gait.SetTranslation(FVector(Pose[Bone].GetTranslation().X + Gait.GetTranslation().X - 2.,
                                                Pose[Bone].GetTranslation().Y, Gait.GetTranslation().Z));
                FTransform Mixed;
                Mixed.Blend(Pose[Bone], Gait, S.Move * (1. - S.Air) * (1. - .92 * S.Compress));
                Pose[Bone] = Mixed;
            }
        }
        // The imported rig faces +Y, Z up. Apply each joint change in mesh space
        // so the mirrored limbs and the modular jacket follow the same arc.
        auto ParentSpace = [&](FCompactPoseBoneIndex Bone) {
            FTransform Parent = FTransform::Identity;
            for (auto I = Pose.GetParentBoneIndex(Bone); I.GetInt() != INDEX_NONE; I = Pose.GetParentBoneIndex(I))
                Parent = Parent * Pose[I];
            return Parent;
        };
        auto Rotate = [&](FName Name, double Pitch, double Roll = 0., double Twist = 0.) {
            const auto Index = Find(Name);
            if (Index.GetInt() == INDEX_NONE)
                return;
            const auto P = ParentSpace(Index).GetRotation();
            const FQuat Q = FQuat(FVector::UpVector, FMath::DegreesToRadians(Twist)) *
                            FQuat(FVector::RightVector, FMath::DegreesToRadians(Roll)) *
                            FQuat(FVector::ForwardVector, FMath::DegreesToRadians(Pitch));
            Pose[Index].SetRotation((P.Inverse() * Q * P * Pose[Index].GetRotation()).GetNormalized());
        };
        auto WorldJoint = [&](FCompactPoseBoneIndex Bone) { return Pose[Bone] * ParentSpace(Bone); };
        auto Swing = [&](FCompactPoseBoneIndex Bone, FVector From, FVector To, double Alpha) {
            if (From.IsNearlyZero() || To.IsNearlyZero())
                return;
            const FQuat P = ParentSpace(Bone).GetRotation();
            const FQuat Delta = FQuat::FindBetweenNormals(From.GetSafeNormal(), To.GetSafeNormal());
            const FQuat Q = FQuat::Slerp(FQuat::Identity, Delta, Alpha);
            Pose[Bone].SetRotation((P.Inverse() * Q * P * Pose[Bone].GetRotation()).GetNormalized());
        };
        const double Air = S.Air, Fold = S.Tuck * Air, Bend = 32. * S.Compress;
        const double Bank = 7. * S.Turn;
        Rotate(TEXT("Spine"), -S.Lean - 7. * Air - .31 * Bend, -Bank, S.Turn * 7.);
        Rotate(TEXT("Spine2"), -3. * Fold - .16 * Bend, -Bank * .25, 4. * S.Turn + S.Look * .24);
        Rotate(TEXT("Neck"), S.Lean * .37 + 4. * Air, Bank * .32, S.Look * .23);
        Rotate(TEXT("Head"), S.Lean * .23 + 3. * Fold + .14 * Bend, Bank * .46, S.Look * .53 + S.Turn * 7.);
        if (S.Wave > .0001)
        {
            // Lead with the elbow, then turn the open palm toward the street.
            const double W = S.Wave;
            const double Sweep = FMath::Sin((S.WaveTime - .57) * 10.6) * FMath::SmoothStep(.42, .74, S.WaveTime);
            Rotate(TEXT("Spine2"), 0., -3. * W, 9. * W);
            Rotate(TEXT("Head"), -7. * W * FMath::Sin(3.5 * S.WaveTime), 3. * W, -13. * W);
            auto Aim = [&](FName Parent, FName Child, FVector Axis, double Alpha) {
                const auto A = Find(Parent), B = Find(Child);
                if (A.GetInt() != INDEX_NONE && B.GetInt() != INDEX_NONE)
                    Swing(A, WorldJoint(B).GetLocation() - WorldJoint(A).GetLocation(), Axis, Alpha);
            };
            Aim(TEXT("RightArm"), TEXT("RightForeArm"), FVector(-.79, .58, -.3), W);
            Aim(TEXT("RightForeArm"), TEXT("RightHand"), FVector(.04 + .23 * Sweep, .34, 1.), W * W);
            const FVector Fingers(.38 * Sweep, .07, 1.);
            Aim(TEXT("RightHand"), TEXT("RightHandMiddle1"), Fingers, W * W);
            const auto Hand = Find(TEXT("RightHand")), Index = Find(TEXT("RightHandIndex1")),
                       Pinky = Find(TEXT("RightHandPinky1"));
            if (Hand.GetInt() != INDEX_NONE && Index.GetInt() != INDEX_NONE && Pinky.GetInt() != INDEX_NONE)
            {
                const FVector Axis = Fingers.GetSafeNormal();
                const FVector Width = WorldJoint(Index).GetLocation() - WorldJoint(Pinky).GetLocation();
                Swing(Hand, FVector::VectorPlaneProject(Width, Axis),
                      FVector::VectorPlaneProject(FVector::ForwardVector, Axis), W * W);
            }
            Aim(TEXT("RightHandIndex1"), TEXT("RightHandIndex2"), Fingers + FVector(.13, 0, 0), W);
            Aim(TEXT("RightHandMiddle1"), TEXT("RightHandMiddle2"), Fingers, W);
            Aim(TEXT("RightHandRing1"), TEXT("RightHandRing2"), Fingers - FVector(.10, 0, 0), W);
            Aim(TEXT("RightHandPinky1"), TEXT("RightHandPinky2"), Fingers - FVector(.24, 0, 0), W);
            Aim(TEXT("RightHandIndex2"), TEXT("RightHandIndex3"), Fingers + FVector(.13, .12, 0), W);
            Aim(TEXT("RightHandMiddle2"), TEXT("RightHandMiddle3"), Fingers + FVector(0, .12, 0), W);
            Aim(TEXT("RightHandRing2"), TEXT("RightHandRing3"), Fingers + FVector(-.10, .14, 0), W);
            Aim(TEXT("RightHandPinky2"), TEXT("RightHandPinky3"), Fingers + FVector(-.24, .17, 0), W);
        }
        for (bool Left : {true, false})
        {
            const double Side = Left ? 1. : -1.;
            const bool Leading = Side == S.Lead;
            const double Thigh = Leading ? 20. * Air + 42. * Fold : -8. * Air + 11. * Fold;
            const double Knee = Leading ? -24. * Air - 42. * Fold : -30. * Air - 48. * Fold;
            Rotate(Left ? TEXT("LeftUpLeg") : TEXT("RightUpLeg"), Thigh + Bend);
            Rotate(Left ? TEXT("LeftLeg") : TEXT("RightLeg"), Knee - 2. * Bend);
            Rotate(Left ? TEXT("LeftFoot") : TEXT("RightFoot"), Bend - .64 * (Thigh + Knee) - 13. * Air);
            Rotate(Left ? TEXT("LeftArm") : TEXT("RightArm"), (Leading ? -31. : 39.) * Air + 12. * S.Compress,
                   -Side * (15. * Air + 9. * Fold + 9. * S.Compress));
            Rotate(Left ? TEXT("LeftForeArm") : TEXT("RightForeArm"),
                   (Leading ? 18. : 42.) * Air + 8. * S.Compress);
        }
        if (Hips.GetInt() != INDEX_NONE)
        {
            // Use the support shoe after blending. Preserve the suspension
            // phase of a sprint and don't pull a jumping character downward.
            double Clearance = 1000.;
            for (const FName Name : {FName(TEXT("LeftFoot")), FName(TEXT("RightFoot")), FName(TEXT("LeftToeBase")),
                                     FName(TEXT("RightToeBase"))})
            {
                const auto Bone = Find(Name);
                if (Bone.GetInt() == INDEX_NONE)
                    continue;
                const double Sole = Name == TEXT("LeftFoot") || Name == TEXT("RightFoot") ? 7. : 3.;
                const double Height = (Pose[Bone] * ParentSpace(Bone)).GetLocation().Z;
                Clearance = FMath::Min(Clearance, Height - Sole);
            }
            const double Contact = FMath::Max(1. - S.Run, FMath::SmoothStep(0., .25, S.Compress));
            if (Clearance < 1000.)
            {
                const double Ground = 1. - S.Air;
                const double Drop = FMath::Clamp(Clearance, -4., 19.) * Contact * Ground;
                const double Pelvis = FMath::Clamp(FMath::Min(S.Support[0], S.Support[1]), -17., 10.) * Ground;
                Pose[Hips].AddToTranslation(
                    ParentSpace(Hips).InverseTransformVector(FVector(0, 0, Pelvis - Drop)));
                for (int I = 0; I < 2; ++I)
                {
                    const double Lift = FMath::Clamp(S.Support[I] * Ground - Pelvis, -5., 22.);
                    if (FMath::Abs(Lift) < .02 && FMath::Abs(S.Slope[I]) * Ground < .001)
                        continue;
                    const auto Hip = Find(I ? TEXT("RightUpLeg") : TEXT("LeftUpLeg"));
                    const auto Knee = Find(I ? TEXT("RightLeg") : TEXT("LeftLeg"));
                    const auto Ankle = Find(I ? TEXT("RightFoot") : TEXT("LeftFoot"));
                    if (Hip.GetInt() == INDEX_NONE || Knee.GetInt() == INDEX_NONE || Ankle.GetInt() == INDEX_NONE)
                        continue;
                    const FVector H = WorldJoint(Hip).GetLocation(), K = WorldJoint(Knee).GetLocation();
                    const FTransform Foot = WorldJoint(Ankle);
                    const FVector A = Foot.GetLocation();
                    // Maintain segment lengths and the original knee plane.
                    // Keep the authored swing clearance over a higher step.
                    const double Upper = (K - H).Size(), Lower = (A - K).Size();
                    if (Upper < 1. || Lower < 1.)
                        continue;
                    const FVector Reach = A + FVector(0, 0, Lift) - H;
                    const FVector Axis = Reach.GetSafeNormal();
                    const double D =
                        FMath::Clamp(Reach.Size(), FMath::Abs(Upper - Lower) + .01, Upper + Lower - .01);
                    const double Along = (D * D + Upper * Upper - Lower * Lower) / (2. * D);
                    const FVector Plane = FVector::VectorPlaneProject(K - H, (A - H).GetSafeNormal());
                    const FVector Pole =
                        FVector::VectorPlaneProject(Plane.SizeSquared() > .25 ? Plane : FVector::RightVector, Axis)
                            .GetSafeNormal();
                    const FVector UpperTarget =
                        Axis * Along + Pole * FMath::Sqrt(FMath::Max(0., Upper * Upper - Along * Along));
                    Swing(Hip, K - H, UpperTarget, 1.);
                    Swing(Knee, WorldJoint(Ankle).GetLocation() - WorldJoint(Knee).GetLocation(),
                          Axis * D - UpperTarget, 1.);
                    const double Plant = 1. - FMath::SmoothStep(8., 19., A.Z - Pelvis);
                    const FQuat Tilt(FVector::ForwardVector, S.Slope[I] * Ground * Plant);
                    Pose[Ankle].SetRotation(
                        (ParentSpace(Ankle).GetRotation().Inverse() * Tilt * Foot.GetRotation()).GetNormalized());
                }
            }
        }
        return true;
    }
};
} // namespace

FAnimInstanceProxy* UKabirAnim::CreateAnimInstanceProxy()
{
    return new FKabirProxy(this);
}
void UKabirAnim::DestroyAnimInstanceProxy(FAnimInstanceProxy* Proxy)
{
    delete static_cast<FKabirProxy*>(Proxy);
}
