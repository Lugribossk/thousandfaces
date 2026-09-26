import {describe, expect, it} from "vitest";

import {
    largestDeviceMiB,
    type NvidiaGpu,
    parseNvidiaSmi,
    pickLlamacppBuild
} from "../../../src/electron/servers/llamacppBuilds.ts";

const gpu = (overrides: Partial<NvidiaGpu>): NvidiaGpu => ({
    name: "NVIDIA GeForce RTX 4090",
    driverVersion: "581.29",
    memoryMiB: 24564,
    computeCapability: 8.9,
    ...overrides
});

describe("pickLlamacppBuild", () => {
    it("takes CUDA 13 with its runtime for a recent card and driver", () => {
        const build = pickLlamacppBuild("win32", "x64", [gpu({})]);
        expect(build?.id).toBe("win-cuda-13.4-x64");
        expect(build?.files.map(file => file.name)).toEqual([
            expect.stringMatching(/^llama-b\d+-bin-win-cuda-13\.4-x64\.zip$/),
            "cudart-llama-bin-win-cuda-13.4-x64.zip"
        ]);
    });

    it("falls back to CUDA 12 for a card CUDA 13 dropped or a driver too old for it", () => {
        expect(pickLlamacppBuild("win32", "x64", [gpu({computeCapability: 6.1})])?.id).toBe("win-cuda-12.4-x64");
        expect(pickLlamacppBuild("linux", "x64", [gpu({driverVersion: "550.54.14"})])?.id).toBe("ubuntu-cuda-12.8-x64");
        expect(pickLlamacppBuild("win32", "x64", [gpu({computeCapability: undefined})])?.id).toBe("win-cuda-12.4-x64");
    });

    it("takes Vulkan without an NVIDIA card or with an ancient driver", () => {
        expect(pickLlamacppBuild("win32", "x64", [])?.id).toBe("win-vulkan-x64");
        expect(pickLlamacppBuild("linux", "x64", [gpu({driverVersion: "470.256.02"})])?.id).toBe("ubuntu-vulkan-x64");
    });

    it("goes by the card with the most memory", () => {
        const old = gpu({name: "GTX 1050", memoryMiB: 2048, computeCapability: 6.1});
        expect(pickLlamacppBuild("win32", "x64", [old, gpu({})])?.id).toBe("win-cuda-13.4-x64");
    });

    it("takes Metal on a Mac and nothing where there is no build", () => {
        expect(pickLlamacppBuild("darwin", "arm64", [])?.backend).toBe("Metal");
        expect(pickLlamacppBuild("freebsd", "x64", [])).toBeUndefined();
    });
});

describe("parseNvidiaSmi", () => {
    it("reads one GPU per line, with or without the compute capability", () => {
        expect(parseNvidiaSmi("NVIDIA GeForce RTX 4090, 581.29, 24564, 8.9\r\nQuadro P4000, 470.10, 8192\r\n")).toEqual(
            [gpu({}), {name: "Quadro P4000", driverVersion: "470.10", memoryMiB: 8192, computeCapability: undefined}]
        );
    });

    it("skips lines that are not a GPU, like an error message", () => {
        expect(parseNvidiaSmi("No devices were found\n")).toEqual([]);
    });
});

describe("largestDeviceMiB", () => {
    it("takes the largest of the listed devices", () => {
        const output = [
            "0.00.000.711 I srv  llama_server: initializing ...",
            "Available devices:",
            "  Vulkan0: Intel(R) Iris(R) Xe Graphics (16188 MiB, 15420 MiB free)",
            "  CUDA0: NVIDIA GeForce RTX 4090 (24564 MiB, 23000 MiB free)"
        ].join("\n");
        expect(largestDeviceMiB(output)).toBe(24564);
    });

    it("is undefined without devices", () => {
        expect(largestDeviceMiB("Available devices:\n")).toBeUndefined();
    });
});
