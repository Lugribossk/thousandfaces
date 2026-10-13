// The llama.cpp builds the app installs and how it picks one for the machine. No Electron or Node imports, so the
// choice can be tested on its own. See .claude/docs/local-server-install-notes.md for the release layout.

/** A download with the size and SHA-256 that GitHub lists for it. */
export type ReleaseFile = {name: string; url: string; bytes: number; sha256: string};

/** One build of the server for one kind of machine, as the archives that make it up. */
export type ServerBuild = {
    /** Recorded with the install, e.g. "win-cuda-13.4-x64". */
    id: string;
    /** For the user, e.g. "CUDA 13". */
    backend: string;
    files: ReleaseFile[];
};

/**
 * Pinned since the serve arguments in llamacppSetup.ts are checked against it. Update the hashes along with it. The
 * build that the v0.6.0 release tags, which itself has no downloads.
 */
export const llamacppVersion = "b11429";

const releaseFile = (name: string, bytes: number, sha256: string): ReleaseFile => ({
    name,
    url: `https://github.com/ggml-org/llama.cpp/releases/download/${llamacppVersion}/${name}`,
    bytes,
    sha256
});

const builds = {
    windowsCuda13: {
        id: "win-cuda-13.4-x64",
        backend: "CUDA 13",
        files: [
            releaseFile(
                `llama-${llamacppVersion}-bin-win-cuda-13.4-x64.zip`,
                153089864,
                "76ddc6eff2389570789ed608881efc6977751a722015d8e8c94f302224ff1a3a"
            ),
            // The CUDA libraries, so only the driver has to be installed.
            releaseFile(
                "cudart-llama-bin-win-cuda-13.4-x64.zip",
                423535356,
                "738f8c251ac22b70c3ae6f83a10cf222725df0395246a2cf58f32bdb85fbe668"
            )
        ]
    },
    windowsCuda12: {
        id: "win-cuda-12.4-x64",
        backend: "CUDA 12",
        files: [
            releaseFile(
                `llama-${llamacppVersion}-bin-win-cuda-12.4-x64.zip`,
                264478423,
                "dd6df685c1024e6aa55ca55ad35038692d5e284d4dc895e7a646c3245d3d14ff"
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
                33337769,
                "1bfe78ad9168b79fa02bf67f6af9f5e17a966d824d77238517f7bef12ac73b36"
            )
        ]
    },
    windowsArmCpu: {
        id: "win-cpu-arm64",
        backend: "CPU",
        files: [
            releaseFile(
                `llama-${llamacppVersion}-bin-win-cpu-arm64.zip`,
                12229035,
                "ee0f631a9e58b146ff50714099d9cb498906af3143a773b580093a9214a8d1e5"
            )
        ]
    },
    linuxCuda13: {
        id: "ubuntu-cuda-13.4-x64",
        backend: "CUDA 13",
        files: [
            releaseFile(
                `llama-${llamacppVersion}-bin-ubuntu-cuda-13.4-x64.tar.gz`,
                152519318,
                "8082b7eaa74a714c9fecca19128f751c8e32da763ee8096b8ad1e824da7621d3"
            ),
            releaseFile(
                `cudart-llama-${llamacppVersion}-bin-ubuntu-cuda-13.4-x64.tar.gz`,
                440236630,
                "93d18648d815b2bd624d83d82f653e1db97afb478f02064305fe3cf570040a6d"
            )
        ]
    },
    linuxCuda12: {
        id: "ubuntu-cuda-12.8-x64",
        backend: "CUDA 12",
        files: [
            releaseFile(
                `llama-${llamacppVersion}-bin-ubuntu-cuda-12.8-x64.tar.gz`,
                171651873,
                "b13c64b9224d3c89d9993945d70cc21177ad00178c21b8d34237e3bc139834f1"
            ),
            releaseFile(
                `cudart-llama-${llamacppVersion}-bin-ubuntu-cuda-12.8-x64.tar.gz`,
                594377569,
                "f4ab593e31507320b121f2cb21791f4c72420a2483d3df8bf2ca1a97d04e6845"
            )
        ]
    },
    linuxVulkan: {
        id: "ubuntu-vulkan-x64",
        backend: "Vulkan",
        files: [
            releaseFile(
                `llama-${llamacppVersion}-bin-ubuntu-vulkan-x64.tar.gz`,
                31636673,
                "632c4e98feba2b94407a2130e3133e0c3aefb0ea1ab41337e926d8bfafdd0b74"
            )
        ]
    },
    linuxArmVulkan: {
        id: "ubuntu-vulkan-arm64",
        backend: "Vulkan",
        files: [
            releaseFile(
                `llama-${llamacppVersion}-bin-ubuntu-vulkan-arm64.tar.gz`,
                24845090,
                "702d99c4219b4314cc6d3b10fb41ae96cbfc68226305c2681269dfb51487af34"
            )
        ]
    },
    macArm: {
        id: "macos-arm64",
        backend: "Metal",
        files: [
            releaseFile(
                `llama-${llamacppVersion}-bin-macos-arm64.tar.gz`,
                11971406,
                "740288ec6887be94280a5dfa25b5e23a78285cab104519e6c7e218904ee82459"
            )
        ]
    },
    macIntel: {
        id: "macos-x64",
        backend: "Metal",
        files: [
            releaseFile(
                `llama-${llamacppVersion}-bin-macos-x64.tar.gz`,
                11487431,
                "29ac3ea02be6bd143e824973f2cc5fa74bc4094393a9eaab0ff6814f19dd8522"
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
