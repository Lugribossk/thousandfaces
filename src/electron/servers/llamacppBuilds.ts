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

/** Pinned since the serve arguments in llamacppSetup.ts are checked against it. Update the hashes along with it. */
export const llamacppVersion = "b11203";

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
                152330454,
                "bb1b89fd100c646f4ee1aedcd493207c971edd3e9aa14aefea62d23be1b906f7"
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
                263056822,
                "96cbbc38a42be0032d01880fda776af254cbad538a8149354b8c64f4cb9f58cf"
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
                33062061,
                "1c57f5ca7173479f66c44365056680f23f274f43a3a44eb12f00485af9588189"
            )
        ]
    },
    windowsArmCpu: {
        id: "win-cpu-arm64",
        backend: "CPU",
        files: [
            releaseFile(
                `llama-${llamacppVersion}-bin-win-cpu-arm64.zip`,
                12039991,
                "98348202a4673512803ff2a20289014c79e898cfb234747fa3668122847a3c07"
            )
        ]
    },
    linuxCuda13: {
        id: "ubuntu-cuda-13.4-x64",
        backend: "CUDA 13",
        files: [
            releaseFile(
                `llama-${llamacppVersion}-bin-ubuntu-cuda-13.4-x64.tar.gz`,
                151677328,
                "a9ef1c045fc3cb84c7f6687a3733438d40cd2674472604255fda0811ee80cf26"
            ),
            releaseFile(
                `cudart-llama-${llamacppVersion}-bin-ubuntu-cuda-13.4-x64.tar.gz`,
                440236535,
                "d9f1fe5bdc21e989bdc014c052a6fb37ce4bdab87938e2b728d7e0e4abc2bdcc"
            )
        ]
    },
    linuxCuda12: {
        id: "ubuntu-cuda-12.8-x64",
        backend: "CUDA 12",
        files: [
            releaseFile(
                `llama-${llamacppVersion}-bin-ubuntu-cuda-12.8-x64.tar.gz`,
                170915029,
                "db75bfb9719e2d5f55a1afe9e48d9b432e5422b56c8b36576789a5e33ffa81b6"
            ),
            releaseFile(
                `cudart-llama-${llamacppVersion}-bin-ubuntu-cuda-12.8-x64.tar.gz`,
                594377589,
                "110f1dc140b1a415af7474e75397f249d0fc0969993a65476e674bb27e0b821d"
            )
        ]
    },
    linuxVulkan: {
        id: "ubuntu-vulkan-x64",
        backend: "Vulkan",
        files: [
            releaseFile(
                `llama-${llamacppVersion}-bin-ubuntu-vulkan-x64.tar.gz`,
                31346731,
                "7a281861234a6bcfda73aec471f89debe46e386558d107d807a6b2c2e753651d"
            )
        ]
    },
    linuxArmVulkan: {
        id: "ubuntu-vulkan-arm64",
        backend: "Vulkan",
        files: [
            releaseFile(
                `llama-${llamacppVersion}-bin-ubuntu-vulkan-arm64.tar.gz`,
                24669680,
                "e66131ebd4334ed8a2c55fc9741b8a5a5f8d9de032df7b86043d7c17042fad5b"
            )
        ]
    },
    macArm: {
        id: "macos-arm64",
        backend: "Metal",
        files: [
            releaseFile(
                `llama-${llamacppVersion}-bin-macos-arm64.tar.gz`,
                11755505,
                "cf108f901d15bbc1f0106002404e890b14d6267d054ac06995b1f726a6a5f7e4"
            )
        ]
    },
    macIntel: {
        id: "macos-x64",
        backend: "Metal",
        files: [
            releaseFile(
                `llama-${llamacppVersion}-bin-macos-x64.tar.gz`,
                11309036,
                "72532fd38ea3eeeb7ddb53dd5a53775a3e4d430f08512e021926ad41fa5b358c"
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
