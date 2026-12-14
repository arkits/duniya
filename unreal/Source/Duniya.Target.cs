using UnrealBuildTool;

public class DuniyaTarget : TargetRules
{
    public DuniyaTarget(TargetInfo target) : base(target)
    {
        Type = TargetType.Game;
        DefaultBuildSettings = BuildSettingsVersion.V8;
        IncludeOrderVersion = EngineIncludeOrderVersion.Unreal5_9;
        ExtraModuleNames.Add("Duniya");
    }
}
