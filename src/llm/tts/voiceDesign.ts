/**
 * The attributes OmniVoice designs a voice from, in the groups its vocabulary has. Anything outside this list is rejected
 * by the server, so the editor offers exactly these. The instructions are the picked values joined with commas.
 */
export const voiceAttributes = {
    gender: ["male", "female"],
    age: ["child", "young adult", "middle-aged", "elderly"],
    pitch: ["very low pitch", "low pitch", "moderate pitch", "high pitch", "very high pitch"],
    style: ["whisper"],
    accent: [
        "american accent",
        "british accent",
        "australian accent",
        "canadian accent",
        "indian accent",
        "chinese accent",
        "japanese accent",
        "korean accent",
        "portuguese accent",
        "russian accent"
    ]
} as const;

export type VoiceAttributeGroup = keyof typeof voiceAttributes;

export type VoiceDesign = Partial<Record<VoiceAttributeGroup, string>>;

export const voiceAttributeGroups = Object.keys(voiceAttributes) as VoiceAttributeGroup[];

/** The picked value per group from stored instructions, ignoring anything not in the vocabulary. */
export const parseVoiceInstructions = (instructions: string): VoiceDesign => {
    const design: VoiceDesign = {};
    for (const item of instructions.split(",")) {
        const value = item.trim().toLowerCase();
        for (const group of voiceAttributeGroups) {
            if ((voiceAttributes[group] as readonly string[]).includes(value)) {
                design[group] = value;
            }
        }
    }
    return design;
};

/** The instructions to store and send, in the vocabulary's group order. */
export const formatVoiceInstructions = (design: VoiceDesign): string =>
    voiceAttributeGroups
        .map(group => design[group])
        .filter((value): value is string => !!value)
        .join(", ");
