using UnrealBuildTool;

public class DuniyaEditorTarget : TargetRules
{
    public DuniyaEditorTarget(TargetInfo target) : base(target)
    {
        Type = TargetType.Editor;
        DefaultBuildSettings = BuildSettingsVersion.V8;
        IncludeOrderVersion = EngineIncludeOrderVersion.Unreal5_9;
        ExtraModuleNames.Add("Duniya");
    }
}
