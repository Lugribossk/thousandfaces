// The llama.cpp builds the app installs and how it picks one for the machine. No Electron or Node imports, so the
// choice can be tested on its own. See .claude/docs/local-server-install-notes.md for the release layout.

/** A download with the size and SHA-256 that GitHub lists for it. */
export type ReleaseFile = {name: string; url: string; bytes: number; sha256: string};

/** One build of the server for one kind of machine, as the archives that make it up. */
export type ServerBuild = {
    /** Recorded with the install, e.g. "win-cuda-13.5-x64". */
    id: string;
    /** For the user, e.g. "CUDA 13". */
    backend: string;
    files: ReleaseFile[];
};

/**
 * Pinned since the serve arguments in llamacppSetup.ts are checked against it. Update the hashes along with it. The
 * build that the v1.1.1 release tags, which itself has no downloads.
 */
export const llamacppVersion = "b12977";

const releaseFile = (name: string, bytes: number, sha256: string): ReleaseFile => ({
    name,
    url: `https://github.com/ggml-org/llama.cpp/releases/download/${llamacppVersion}/${name}`,
    bytes,
    sha256
});

const builds = {
    windowsCuda13: {
        id: "win-cuda-13.5-x64",
        backend: "CUDA 13",
        files: [
            releaseFile(
                `llama-${llamacppVersion}-bin-win-cuda-13.5-x64.zip`,
                234761095,
                "9498ee96fc0f1864422d0d9cc82edb0d5e604e3dc1b4dc80560d356a5d623a6e"
            ),
            // The CUDA libraries, so only the driver has to be installed.
            releaseFile(
                "cudart-llama-bin-win-cuda-13.5-x64.zip",
                426314199,
                "c2bf4cc202bfbaaa7a0b75f5082457c3811326947bb216059b72839d844e9cba"
            )
        ]
    },
    windowsCuda12: {
        id: "win-cuda-12.4-x64",
        backend: "CUDA 12",
        files: [
            releaseFile(
                `llama-${llamacppVersion}-bin-win-cuda-12.4-x64.zip`,
                375547503,
                "0a95aeee1a1289fb88b982f40885d9a404a5d924d127c8f8b75e6242a24a9591"
            ),
            releaseFile(
                "cudart-llama-bin-win-cuda-12.4-x64.zip",
                391443627,
                "8c79a9b226de4b3cacfd1f83d24f962d0773be79f1e7b75c6af4ded7e32ae1d6"
            )
        ]
    },
    windowsVulkan: {
        id: "win-vulkan-x64",
        backend: "Vulkan",
        files: [
            releaseFile(
                `llama-${llamacppVersion}-bin-win-vulkan-x64.zip`,
                38599391,
                "7eb25d19b6279242eadcd6bca45a1ffb2660b7de7fe074014ae6e2dc739c511f"
            )
        ]
    },
    windowsArmCpu: {
        id: "win-cpu-arm64",
        backend: "CPU",
        files: [
            releaseFile(
                `llama-${llamacppVersion}-bin-win-cpu-arm64.zip`,
                13533655,
                "623c2062368a14660c16d837c6b9c71e36981f21ed0bb80e226ac631552f0782"
            )
        ]
    },
    linuxCuda13: {
        id: "ubuntu-cuda-13.5-x64",
        backend: "CUDA 13",
        files: [
            releaseFile(
                `llama-${llamacppVersion}-bin-ubuntu-cuda-13.5-x64.tar.gz`,
                233670050,
                "2681e4e0c6ce86cd6ff90130b830a8afbeeb8da66ecb31003c22fd9b3e12b043"
            ),
            releaseFile(
                `cudart-llama-${llamacppVersion}-bin-ubuntu-cuda-13.5-x64.tar.gz`,
                444080262,
                "3be25df1d65371c4d7bba014ed12b8c4f2fcc557c3df2202b781503b6b876ba2"
            )
        ]
    },
    linuxCuda12: {
        id: "ubuntu-cuda-12.8-x64",
        backend: "CUDA 12",
        files: [
            releaseFile(
                `llama-${llamacppVersion}-bin-ubuntu-cuda-12.8-x64.tar.gz`,
                229754183,
                "894a5a682bf6dd95782b2f3225da8eb042ec99dc1d934b0d6d8ac1088a2b9ef9"
            ),
            releaseFile(
                `cudart-llama-${llamacppVersion}-bin-ubuntu-cuda-12.8-x64.tar.gz`,
                594373580,
                "55bdcd57443b431f9397a7256dc9d292ceb9b001e452405be0d72662bc948964"
            )
        ]
    },
    linuxVulkan: {
        id: "ubuntu-vulkan-x64",
        backend: "Vulkan",
        files: [
            releaseFile(
                `llama-${llamacppVersion}-bin-ubuntu-vulkan-x64.tar.gz`,
                36505403,
                "0c594d3959fc30b3bec61f7a6a488552bc78d97f3793ebd9e96400a4c168381a"
            )
        ]
    },
    linuxArmVulkan: {
        id: "ubuntu-vulkan-arm64",
        backend: "Vulkan",
        files: [
            releaseFile(
                `llama-${llamacppVersion}-bin-ubuntu-vulkan-arm64.tar.gz`,
                29302450,
                "de471cf4f19b56cf41e08ea224ab821977a5d04073e493719e1b37fea0148611"
            )
        ]
    },
    macArm: {
        id: "macos-arm64",
        backend: "Metal",
        files: [
            releaseFile(
                `llama-${llamacppVersion}-bin-macos-arm64.tar.gz`,
                17066377,
                "3eca6041c3a4e1a42c56136c34b88c55f5dc52028b8947f3e688548de1d7b1c9"
            )
        ]
    },
    macIntel: {
        id: "macos-x64",
        backend: "Metal",
        files: [
            releaseFile(
                `llama-${llamacppVersion}-bin-macos-x64.tar.gz`,
                12780508,
                "3c8fd1a9910907f13bb47481499222bad2ad47d23772347cb1c16663ace83a0f"
            )
        ]
    }
} satisfies Record<string, ServerBuild>;

export type NvidiaGpu = {
    name: string;
    /** Like "580.97". */
    driverVersion: string;
    memoryMiB: number;
    /** Like 8.9, undefined when nvidia-smi is too old to report it. */
    computeCapability: number | undefined;
};

/** The fields to ask nvidia-smi for, in the order parseNvidiaSmi reads them. Older versions do not know compute_cap. */
export const nvidiaSmiFields = ["name", "driver_version", "memory.total", "compute_cap"];

/** Reads `nvidia-smi --query-gpu=<fields> --format=csv,noheader,nounits`, one line per GPU. */
export const parseNvidiaSmi = (output: string): NvidiaGpu[] =>
    output
        .split(/\r?\n/)
        .map(line => line.split(",").map(field => field.trim()))
        .filter(([name, driverVersion, memory]) => name && driverVersion && Number(memory) > 0)
        .map(([name = "", driverVersion = "", memory, capability]) => ({
            name,
            driverVersion,
            memoryMiB: Number(memory),
            computeCapability: capability && Number(capability) > 0 ? Number(capability) : undefined
        }));

/**
 * The build for the platform and architecture as Node names them. CUDA 13 needs driver 580 and a Turing or newer card,
 * CUDA 12 runs on older cards from driver 528, and everything else gets Vulkan, which runs on any recent GPU.
 */
export const pickLlamacppBuild = (platform: string, arch: string, gpus: NvidiaGpu[]): ServerBuild | undefined => {
    const [gpu] = gpus.toSorted((a, b) => b.memoryMiB - a.memoryMiB);
    const driverMajor = gpu ? Number.parseInt(gpu.driverVersion, 10) : 0;
    const cuda13 = !!gpu && driverMajor >= 580 && (gpu.computeCapability ?? 0) >= 7.5;
    const cuda12 = !!gpu && driverMajor >= 528;
    if (platform === "win32" && arch === "x64") {
        if (cuda13) {
            return builds.windowsCuda13;
        }
        return cuda12 ? builds.windowsCuda12 : builds.windowsVulkan;
    }
    if (platform === "win32" && arch === "arm64") {
        return builds.windowsArmCpu;
    }
    if (platform === "linux" && arch === "x64") {
        if (cuda13) {
            return builds.linuxCuda13;
        }
        return cuda12 ? builds.linuxCuda12 : builds.linuxVulkan;
    }
    if (platform === "linux" && arch === "arm64") {
        return builds.linuxArmVulkan;
    }
    if (platform === "darwin") {
        return arch === "arm64" ? builds.macArm : builds.macIntel;
    }
    return undefined;
};

/** The memory of the largest device in the output of `llama-server --list-devices`, like "Vulkan0: Name (16188 MiB, …)". */
export const largestDeviceMiB = (output: string): number | undefined => {
    const sizes = [...output.matchAll(/^\s*\S+: .*\((\d+) MiB,/gm)].map(([, size]) => Number(size));
    return sizes.length > 0 ? Math.max(...sizes) : undefined;
};

/** What the devices in the output of `--list-devices` run on, like "CUDA" for "CUDA0: NVIDIA GeForce RTX 4090 (…)". */
export const deviceBackends = (output: string): string[] => {
    const names = [...output.matchAll(/^\s*([A-Za-z]+)\d*: .*\(\d+ MiB,/gm)].map(([, name = ""]) =>
        name === "MTL" ? "Metal" : name
    );
    return [...new Set(names)];
};

/** The build from `--version`, like 10970 for "version: 0.4.1-dev (build 10970, commit bfdc32183)". */
export const parseBuildNumber = (output: string): number | undefined => {
    const match = /\bbuild (\d+)/.exec(output);
    return match ? Number(match[1]) : undefined;
};

/** The oldest build the serve arguments are known to work with, a Scoop install of b10970. */
export const oldestTestedBuild = 10970;

/**
 * Whether the executable is the `llama` launcher that llama.app and newer releases have, which serves with `llama
 * serve` and otherwise takes the same arguments as llama-server.
 */
export const isLauncher = (executable: string): boolean => /(^|[\\/])llama(\.exe)?$/i.test(executable);

/**
 * Where llama.cpp downloads -hf models when left to its own settings, in the order common/hf-cache.cpp checks. Undefined
 * when there is no home folder to fall back on.
 */
export const huggingFaceCacheDir = (
    env: Record<string, string | undefined>,
    homeDir: string | undefined,
    join: (...parts: string[]) => string
): string | undefined => {
    const entries: [string | undefined, string[]][] = [
        [env.LLAMA_CACHE, []],
        [env.HF_HUB_CACHE, []],
        [env.HUGGINGFACE_HUB_CACHE, []],
        [env.HF_HOME, ["hub"]],
        [env.XDG_CACHE_HOME, ["huggingface", "hub"]],
        [homeDir, [".cache", "huggingface", "hub"]]
    ];
    const [base, parts = []] = entries.find(([value]) => value) ?? [];
    return base && join(base, ...parts);
};
