#include <emscripten/emscripten.h>
#include <stratus/stratus.h>

#include <algorithm>
#include <cstdio>
#include <memory>
#include <string>
#include <vector>

namespace {

constexpr uint32_t kPrograms = 17;
constexpr uint32_t kBasic = 0;
constexpr uint32_t kStandard = 1;
constexpr uint32_t kOutline = 3;
constexpr uint32_t kBubble = 8;
constexpr uint32_t kCatcher = 10;
constexpr uint32_t kDepth = 13;
constexpr uint32_t kStage = 14;
constexpr uint32_t kShadowSize = 2048;
constexpr uint32_t kReflectionSize = 1024;
constexpr uint32_t kReflectionMap = 0xFFFFFFFF;
constexpr uint32_t kCulls = 3;
constexpr uint32_t kBlends = 3;
constexpr uint32_t kDepthModes = 4;
constexpr uint32_t kAttributes = 7;
constexpr uint32_t kTextures = 3;
constexpr uint32_t kFrameFloats = 92;
constexpr uint32_t kObjectFloats = 56;
constexpr uint32_t kDrawWords = 17;
constexpr uint32_t kSamples = 4;
constexpr uint32_t kBoneFloats = 16;
constexpr uint32_t kBonesPerRow = 256;
constexpr uint32_t kBoneRows = 32;
constexpr uint32_t kObjectsPerRow = 64;
constexpr uint32_t kObjectRows = 64;
constexpr uint32_t kTexelFloats = 4;
constexpr uint32_t kBoneSlot = 5;
constexpr uint32_t kObjectSlot = 6;

std::unique_ptr<stratus::Device> s_device;
stratus::CommandList* s_commands = nullptr;
std::vector<stratus::PipelineHandle> s_pipelines;
std::vector<stratus::SamplerHandle> s_samplers;

struct Target {
    stratus::TextureHandle color;
    stratus::TextureHandle depth;
    stratus::TextureHandle resolve;
};

Target s_main;
Target s_reflection;
Target s_shadow;
stratus::TextureHandle s_environment;
stratus::BufferSlice s_frame;
stratus::BufferSlice s_bones;
bool s_passOpen = false;
uint32_t s_width = 0;
uint32_t s_height = 0;
uint32_t s_samples = 1;
bool s_webGl = false;
stratus::TextureHandle s_boneData;
stratus::TextureHandle s_objectData;

stratus::ShaderHandle loadShader(const char* name, stratus::ShaderStage stage) {
    const std::string path = std::string("/shaders/") + name + (s_webGl ? ".spv" : ".wgsl");
    std::FILE* file = std::fopen(path.c_str(), "rb");
    if (!file) return {};
    std::string code;
    char chunk[4096];
    for (size_t read; (read = std::fread(chunk, 1, sizeof(chunk), file)) > 0;)
        code.append(chunk, read);
    std::fclose(file);
    return s_device->createShader(
        {.stage = stage, .code = std::as_bytes(std::span(code)), .entryPoint = name});
}

bool createPipelines() {
    const auto mesh = loadShader("vsMain", stratus::ShaderStage::Vertex);
    const auto outline = loadShader("vsOutline", stratus::ShaderStage::Vertex);
    const char* fragments[kPrograms] = {
        "psBasic",   "psStandard", "psToon",   "psOutline", "psSky",     "psHill",
        "psCity",    "psSeat",     "psBubble", "psWater",   "psCatcher", "psBackdrop",
        "psPainted", "psDepth",    "psStage",  "psPvToon",  "psPvWater"};
    const stratus::VertexFormat formats[kAttributes] = {
        stratus::VertexFormat::Float3, stratus::VertexFormat::Float3, stratus::VertexFormat::Float2,
        stratus::VertexFormat::Float4, stratus::VertexFormat::Float4, stratus::VertexFormat::Float4,
        stratus::VertexFormat::Float2};
    const uint32_t strides[kAttributes] = {12, 12, 8, 16, 16, 16, 8};
    stratus::VertexBufferLayout layouts[kAttributes];
    stratus::VertexAttribute attributes[kAttributes];
    for (uint32_t i = 0; i < kAttributes; ++i) {
        layouts[i] = {.stride = strides[i]};
        attributes[i] = {.location = i, .buffer = i, .format = formats[i]};
    }

    for (uint32_t program = 0; program < kPrograms; ++program) {
        const auto fragment = loadShader(fragments[program], stratus::ShaderStage::Fragment);
        for (uint32_t cull = 0; cull < kCulls; ++cull) {
            for (uint32_t blend = 0; blend < kBlends; ++blend) {
                for (uint32_t depth = 0; depth < kDepthModes; ++depth) {
                    const bool any = program == kBasic || program == kStandard || program >= kStage;
                    const uint32_t wanted = program == kBubble || program == kCatcher ? 1 : 0;
                    if (!any && blend != wanted) {
                        s_pipelines.push_back({});
                        continue;
                    }
                    stratus::PipelineDesc desc;
                    desc.vertex = program == kOutline ? outline : mesh;
                    desc.fragment = fragment;
                    desc.colorFormat = stratus::TextureFormat::RGBA8;
                    desc.vertexBuffers = layouts;
                    desc.attributes = attributes;
                    desc.depthStencil = true;
                    desc.depth = {.test = (depth & 1) != 0, .write = (depth & 2) != 0};
                    desc.cull = static_cast<stratus::CullMode>(cull);
                    desc.blend.enabled = blend != 0;
                    if (blend == 2) desc.blend.dstColor = stratus::BlendFactor::One;
                    desc.samples = program == kDepth ? 1 : s_samples;
                    const auto pipeline = s_device->createPipeline(desc);
                    if (!pipeline) return false;
                    s_pipelines.push_back(pipeline);
                }
            }
        }
    }
    return true;
}

stratus::TextureHandle createData(uint32_t floatsPerRow, uint32_t rows) {
    return s_device->createTexture({.format = stratus::TextureFormat::RGBA32F,
                                    .width = floatsPerRow / kTexelFloats,
                                    .height = rows});
}

void writeData(stratus::TextureHandle texture, const float* data, uint32_t floatsPerRow,
               uint32_t rows) {
    s_commands->updateTexture(
        texture, {.width = floatsPerRow / kTexelFloats, .height = rows},
        std::as_bytes(std::span(data, size_t{floatsPerRow} * rows)));
}

Target createTarget(uint32_t width, uint32_t height, uint32_t samples) {
    Target target;
    stratus::TextureDesc desc;
    desc.width = width;
    desc.height = height;
    desc.renderTarget = true;
    target.resolve = s_device->createTexture(desc);
    desc.samples = samples;
    if (samples > 1) target.color = s_device->createTexture(desc);
    desc.format = stratus::TextureFormat::DepthStencil;
    target.depth = s_device->createTexture(desc);
    return target;
}

void destroyTarget(const Target& target) {
    for (const auto texture : {target.color, target.depth, target.resolve})
        if (texture) s_device->destroy(texture);
}

} // namespace

extern "C" {

EMSCRIPTEN_KEEPALIVE int sr_init(const char* selector, uint32_t width, uint32_t height, uint32_t webgl) {
    static std::string s_selector;
    s_selector = selector;
    s_webGl = webgl != 0;
    s_device = stratus::createDevice(
        {.backend = s_webGl ? stratus::Backend::OpenGLES : stratus::Backend::WebGPU,
         .window = {stratus::WindowSystem::HtmlCanvas, nullptr, s_selector.data()},
         .width = width,
         .height = height,
         .transparent = true});
    if (!s_device) return 0;
    s_samples = std::min(kSamples, s_device->maxSamples());
    for (const auto address : {stratus::AddressMode::ClampToEdge, stratus::AddressMode::Repeat,
                               stratus::AddressMode::MirroredRepeat}) {
        s_samplers.push_back(s_device->createSampler(
            {.addressU = address, .addressV = address, .maxAnisotropy = 4.0f}));
    }
    if (!createPipelines()) return 0;
    if (s_webGl) {
        s_boneData = createData(kBonesPerRow * kBoneFloats, kBoneRows);
        s_objectData = createData(kObjectsPerRow * kObjectFloats, kObjectRows);
        if (!s_boneData || !s_objectData) return 0;
    }
    s_reflection = createTarget(kReflectionSize, kReflectionSize, s_samples);
    s_shadow = createTarget(kShadowSize, kShadowSize, 1);
    return 1;
}

EMSCRIPTEN_KEEPALIVE void sr_environment(const uint8_t* data, uint32_t bytes, uint32_t size,
                                         uint32_t levels) {
    s_environment = s_device->createTexture({.type = stratus::TextureType::Cube,
                                             .format = stratus::TextureFormat::RGBA16F,
                                             .width = size,
                                             .height = size,
                                             .layers = 6,
                                             .data = std::as_bytes(std::span(data, bytes)),
                                             .mipLevels = levels});
}

EMSCRIPTEN_KEEPALIVE void sr_destroy() {
    s_pipelines.clear();
    s_samplers.clear();
    s_device.reset();
}

EMSCRIPTEN_KEEPALIVE uint32_t sr_max_size() {
    return s_device->limits().maxTextureSize;
}

EMSCRIPTEN_KEEPALIVE const char* sr_adapter() {
    return s_device->adapterName();
}

EMSCRIPTEN_KEEPALIVE double sr_memory(uint32_t textures) {
    const auto stats = s_device->memoryStats();
    return static_cast<double>(textures ? stats.textureBytes : stats.bufferBytes);
}

EMSCRIPTEN_KEEPALIVE uint32_t sr_buffer(const uint8_t* data, uint32_t bytes, uint32_t usage) {
    return s_device
        ->createBuffer({.data = std::as_bytes(std::span(data, bytes)),
                        .usage = static_cast<stratus::BufferUsage>(usage)})
        .id;
}

EMSCRIPTEN_KEEPALIVE void sr_update_buffer(uint32_t id, const uint8_t* data, uint32_t bytes) {
    s_device->updateBuffer({id}, 0, std::as_bytes(std::span(data, bytes)));
}

EMSCRIPTEN_KEEPALIVE void sr_destroy_buffer(uint32_t id) {
    s_device->destroy(stratus::BufferHandle{id});
}

EMSCRIPTEN_KEEPALIVE uint32_t sr_texture(const uint8_t* data, uint32_t width, uint32_t height,
                                         uint32_t srgb, uint32_t mipmaps) {
    stratus::TextureDesc desc;
    desc.format = srgb ? stratus::TextureFormat::RGBA8Srgb : stratus::TextureFormat::RGBA8;
    desc.width = width;
    desc.height = height;
    desc.data = std::as_bytes(std::span(data, size_t{width} * height * 4));
    if (mipmaps) {
        desc.mipLevels = stratus::kFullMipChain;
        desc.generateMipmaps = true;
    }
    return s_device->createTexture(desc).id;
}

EMSCRIPTEN_KEEPALIVE void sr_destroy_texture(uint32_t id) {
    s_device->destroy(stratus::TextureHandle{id});
}

EMSCRIPTEN_KEEPALIVE int sr_begin(uint32_t width, uint32_t height, const float* bones,
                                  uint32_t boneCount) {
    if (width != s_width || height != s_height) {
        s_width = width;
        s_height = height;
        s_device->resize(width, height);
        destroyTarget(s_main);
        s_main = createTarget(width, height, s_samples);
    }
    s_commands = s_device->beginFrame();
    s_passOpen = false;
    if (!s_commands) return 0;
    if (s_webGl)
        writeData(s_boneData, bones, kBonesPerRow * kBoneFloats,
                  (boneCount + kBonesPerRow - 1) / kBonesPerRow);
    else
        s_bones = s_commands->writeTransient(
            std::as_bytes(std::span(bones, size_t{boneCount} * kBoneFloats)),
            stratus::BufferUsage::Storage);
    return 1;
}

EMSCRIPTEN_KEEPALIVE void sr_pass(uint32_t kind, const float* frame, const float* objects,
                                  const uint32_t* draws, uint32_t objectCount, uint32_t drawCount,
                                  float r, float g, float b) {
    if (!s_commands) return;
    if (s_passOpen) s_commands->endRenderPass();
    if (s_webGl && drawCount)
        writeData(s_objectData, objects, kObjectsPerRow * kObjectFloats,
                  (objectCount + kObjectsPerRow - 1) / kObjectsPerRow);
    const Target& target = kind == 0 ? s_shadow : kind == 1 ? s_reflection : s_main;
    stratus::RenderPassDesc pass;
    pass.target = target.color ? target.color : target.resolve;
    pass.resolveTarget = target.color ? target.resolve : stratus::TextureHandle{};
    pass.depthStencil = target.depth;
    pass.clearColor = {r, g, b, 1.0f};
    s_commands->beginRenderPass(pass);
    s_passOpen = true;
    if (!drawCount) return;

    const auto frameSlice = s_commands->writeTransient(
        std::as_bytes(std::span(frame, kFrameFloats)), stratus::BufferUsage::Uniform);
    s_commands->setUniformBuffer(0, frameSlice.buffer, frameSlice.offset);
    if (s_webGl) {
        s_commands->setTexture(kBoneSlot, s_boneData);
        s_commands->setTexture(kObjectSlot, s_objectData);
    } else {
        const auto objectSlice = s_commands->writeTransient(
            std::as_bytes(std::span(objects, size_t{objectCount} * kObjectFloats)),
            stratus::BufferUsage::Storage);
        s_commands->setBuffer(0, s_bones.buffer, s_bones.offset);
        s_commands->setBuffer(1, objectSlice.buffer, objectSlice.offset);
    }
    s_commands->setTexture(3, s_environment);
    s_commands->setSampler(3, s_samplers[0]);
    s_commands->setTexture(4, s_shadow.resolve);

    for (uint32_t n = 0; n < drawCount; ++n) {
        const uint32_t* draw = draws + n * kDrawWords;
        const uint32_t pipeline = draw[0];
        if (pipeline >= s_pipelines.size() || !s_pipelines[pipeline]) continue;
        s_commands->setPipeline(s_pipelines[pipeline]);
        for (uint32_t i = 0; i < kAttributes; ++i)
            s_commands->setVertexBuffer(i, {draw[1 + i]});
        for (uint32_t i = 0; i < kTextures; ++i) {
            const uint32_t map = draw[8 + i];
            s_commands->setTexture(i, map == kReflectionMap ? s_reflection.resolve
                                                            : stratus::TextureHandle{map});
            s_commands->setSampler(i, s_samplers[(draw[11] >> (i * 4)) & 0xF]);
        }
        const uint32_t indexBuffer = draw[12];
        const uint32_t first = draw[13];
        const uint32_t count = draw[14];
        const uint32_t firstInstance = draw[15];
        const uint32_t instances = draw[16];
        if (indexBuffer) {
            s_commands->setIndexBuffer({indexBuffer}, stratus::IndexType::Uint32);
            s_commands->drawIndexed(count, instances, first, 0, firstInstance);
        } else {
            s_commands->draw(count, instances, first, firstInstance);
        }
    }
}

EMSCRIPTEN_KEEPALIVE void sr_end() {
    if (!s_commands) return;
    if (s_passOpen) s_commands->endRenderPass();
    s_commands->blit({.source = s_main.resolve});
    s_device->endFrame();
    s_commands = nullptr;
    s_passOpen = false;
}
}
