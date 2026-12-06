# Launch options & console commands

## Recommended launch options

```
-novid -console -nojoy -forcenovsync -prewarm_panorama -favor_consistent_framerate -skip_download_player_info -nohltv
```

Add `-dx11` (Windows) or `-vulkan` (Windows / Linux) at the start. On Linux, if you use env vars or wrappers (e.g. `gamemoderun`), put them before `%command%` and all `-` flags after `%command%`.

## Launch options

Checked against Dota 2 Linux binaries (`ClientVersion=7010`) via Source 2 `CUtlStringToken` hashes (lowercase MurmurHash2, seed `0x31415926`).

| Flag | `murmur2_hex` | Status | Modules | Description |
| :--- | :---: | :---: | :--- | :--- |
| `-dx11` | `0x8a98be82` | `ALIVE` | `librendersystemempty.so`, `librendersystemvulkan.so` | Use DirectX 11 renderer (Windows) |
| `-vulkan` | `0x0f7e9649` | `ALIVE` | `libengine2.so`, `librendersystemempty.so`, `librendersystemvulkan.so` | Use Vulkan renderer (Windows / Linux) |
| `-novid` | `0x43007fa2` | `ALIVE` | `libclient.so` | Skip the intro video |
| `-console` | `0x023d1f61` | `ALIVE` | `libengine2.so` | Enable developer console |
| `-nojoy` | `0x2cfcfd1c` | `ALIVE` | `libinputsystem.so`, `libpanorama.so` | Disable joystick/controller polling |
| `-forcenovsync` | `0x3df6052e` | `ALIVE` | `libengine2.so` | Force VSync off on startup |
| `-prewarm_panorama` | `0x9511255e` | `ALIVE` | `libclient.so` | Pre-warm UI panels on startup (reduces first-open lag in shop/scoreboard/armory) |
| `-favor_consistent_framerate` | `0x43c83042` | `ALIVE` | `libengine2.so` | Prefer steadier frame pacing |
| `-skip_download_player_info` | `0xb5f9738e` | `ALIVE` | `libclient.so` | Skip downloading extra player profile data in menus |
| `-nohltv` | `0x7ba87a01` | `ALIVE` | `libengine2.so` | Disable SourceTV |
| `-threads <N>` | `0x953773af` | `ALIVE` | `libengine2.so`, `libtier0.so` | Set worker thread count (`physical cores + 1` on non-hybrid CPUs, e.g. `7` for 6-core, `9` for 8-core) |
| `-language <lang>` | `0xbe3fbfe8` | `ALIVE` | `libengine2.so`, `liblocalize.so` | Override game language (e.g. `-language english`, `-language russian`) |
| `-high` | `0xebc90c32` | `ALIVE` | `libengine2.so` | Raise process priority (mainly Windows) |
| `-set_power_qos_disable` | `0xcf571fda` | `ALIVE` | `libengine2.so` | Disable Windows 11 EcoQoS throttling on hybrid CPUs (Windows only) |
| `-r_max_device_threads 32` | `0x99f92ccb` | `WIN DX11` | `rendersystemdx11.dll` | Raise DX11 render thread limit (Windows DX11 only; absent in Vulkan) |
| `-sdlaudiodriver <drv>` | `0xe8f3ccd5` | `ALIVE` | `libsoundsystem.so` | Select SDL3 audio backend on Linux (`pipewire`, `pulseaudio`, `alsa`) |

## Console commands

### Performance & latency

| Command | Module | Default | Description |
| :--- | :--- | :---: | :--- |
| `fps_max <N>` | `libengine2.so` | `120` | In-game FPS cap (`0` = uncapped; slightly below monitor Hz if using FreeSync/G-Sync) |
| `fps_max_ui <N>` | `libengine2.so` | `0` | Main menu FPS cap (e.g. `60`-`120` to reduce idle GPU load) |
| `r_low_latency <0\|1\|2>` | `librendersystemvulkan.so` | `1` | NVIDIA Reflex / AMD Anti-Lag 2 (`0` off, `1` on, `2` Reflex + Boost on NVIDIA) |
| `engine_low_latency_sleep_after_client_tick 1` | `libengine2.so` | `0` | Move low-latency sleep after client tick (active when `r_low_latency` > 0) |
| `cl_interp_parallel 1` | `libclient.so` | `0` | Parallelize entity interpolation across CPU threads |
| `cl_pred_parallel_postnetwork 1` | `libclient.so` | `0` | Parallelize post-network client prediction |
| `r_ui_update_parallel_with_server 1` | `libengine2.so` | `0` | Update UI in parallel with server tick |
| `r_texture_pool_size <MB>` | `librendersystemvulkan.so` | `1600` | Texture streaming pool size (`2048`-`2560` for 6 GB VRAM, `3072`-`4096` for 8+ GB) |
| `r_allow_low_gpu_memory_mode <0\|1>` | `librendersystemvulkan.so` | `1` | Low VRAM mode (`1` for <= 3 GB VRAM / iGPU, `0` for 4+ GB VRAM) |
| `engine_no_focus_sleep <ms>` | `libengine2.so` | `20` | Sleep delay while alt-tabbed (`0` to keep full FPS in background) |

### Main menu & UI

| Command | Module | Default | Description |
| :--- | :--- | :---: | :--- |
| `r_dashboard_render_quality 0` | `libclient.so` | `1` | Lower dashboard render quality |
| `panorama_disable_blur 1` | `libpanorama.so` | `0` | Disable menu/HUD blur |
| `panorama_disable_box_shadow 1` | `libpanorama.so` | `0` | Disable UI box shadows |
| `panorama_disable_draw_text_shadow 1` | `libpanorama.so` | `0` | Disable UI text shadows |
| `panorama_worldpanel_update_culling 1` | `libclient.so` | `0` | Cull updates for distant 3D UI panels |
| `r_dota_disable_portrait_world_renderer 1` | `libclient.so` | `0` | Disable 3D hero previews in menus/Armory for higher menu FPS |
| `dota_join_regional_chat_channel 0` | `libclient.so` | `0` | Do not auto-join regional chat on startup |
| `dota_hud_contextual_tips_disable 1` | `libclient.so` | `0` | Disable contextual HUD tips |

### Graphics & particles

| Command | Module | Default | Description |
| :--- | :--- | :---: | :--- |
| `cl_particle_fallback_base <0..4>` | `libparticles.so` | `0` | Particle detail fallback (`0` ultra, `2` balanced, `4` aggressive) |
| `cl_particle_fallback_multiplier 4` | `libparticles.so` | `0` | Scale particle fallback in dense teamfights |
| `cl_ragdoll_limit 4` | `libclient.so` | `20` | Limit corpse ragdolls in fights |
| `r_RainParticleDensity 0` | `libclient.so` | `1` | Disable rain weather particles |
| `dota_disable_particle_lights 1` | `libclient.so` | `0` | Disable dynamic lights from spell particles |
| `cl_globallight_shadow_mode 0` | `libclient.so` | `2` | Disable global map shadows (`0` off, `1` med, `2` high) |
| `r_dosta_allow_spotlight_shadows 0` | `libclient.so` | `1` | Disable spotlight shadows (spelled `r_dosta_` in the engine) |
| `dota_cheap_water 1` | `libclient.so` | `0` | Simplify water rendering |
| `r_grass_quality 0` | `libworldrenderer.so` | `2` | Disable grass |
| `dota_ambient_creatures 0` | `libclient.so` | `1` | Disable ambient map critters |
| `dota_ambient_cloth 0` | `libclient.so` | `1` | Disable ambient cloth simulation |
| `r_dota_allow_wind_on_trees 0` | `libclient.so` | `1` | Disable tree wind animation |
| `r_world_wind_strength 0` | `libworldrenderer.so` | `40` | Set world wind strength to zero |
| `r_dota_render_2d_skybox 0` | `libclient.so` | `1` | Disable off-map 2D skybox |
| `r_dota_render_3d_skybox 0` | `libclient.so` | `1` | Disable off-map 3D skybox |
| `r_dota_allow_desaturate_layers 0` | `libclient.so` | `1` | Remove greyscale filter on death/pause |
| `r_dota_color_correction 0` | `libclient.so` | `1` | Disable map color correction |
| `r_dota_normal_maps 0` | `libclient.so` | `1` | Disable terrain/unit normal maps |

### Network & input

| Command | Module | Default | Description |
| :--- | :--- | :---: | :--- |
| `cl_network_quality2 1` | `libclient.so` | `-1` | High-end network mode (set before `rate`/`cl_updaterate`, as changing it resets them) |
| `rate 1000000` | `libengine2.so` | `80000` | Max receive bandwidth in bytes/sec |
| `cl_updaterate 60` | `libclient.so` | `20` | Requested server snapshots/sec (clamped to 30 in matchmaking) |
| `cl_interp_ratio <1\|2>` | `libclient.so` | `2` | Interpolation window (`1` for stable internet, `2` if you have jitter/loss) |
| `cl_smooth <0\|1>` | `libclient.so` | `1` | Smooth prediction errors (`0` on clean connection, `1` on packet loss) |
| `input_button_code_is_scan_code_scd 1` | `libengine2.so` | `1` | Bind hotkeys by physical key position (independent of keyboard layout) |
| `cl_joystick_enabled 0` | `libinputsystem.so` | `1` | Disable controller input in InputSystem |
| `panorama_joystick_enabled 0` | `libpanorama.so` | `1` | Disable controller input in Panorama UI |

### Audio

| Command | Module | Default | Description |
| :--- | :--- | :---: | :--- |
| `dota_enable_spatial_audio 0` | `libsoundsystem.so` | `1` (`gameinfo.gi`) | Disable spatial audio processing |
| `snd_steamaudio_enable_reverb 0` | `libsoundsystem.so` | `0` | Disable SteamAudio reverb |
| `snd_steamaudio_enable_perspective_correction 0` | `libsteamaudio.so` | `1` (`gameinfo.gi`) | Disable SteamAudio perspective correction |
| `snd_mixahead 0.001` | `libsoundsystem.so` | `0.001` | Audio mixahead buffer in seconds (raise to `0.015`-`0.025` only if sound crackles) |

## Outdated / removed

| Flag / Command | `murmur2_hex` | Status | Modules | Notes |
| :--- | :---: | :---: | :---: | :--- |
| `-map` | `0x6ef6dc59` | `DEAD` | `-` | Asset prewarming already runs by default unless `-noprewarm` is passed |
| `-nocrashdialog` | `0xfd731c12` | `DEAD` | `-` | Removed Source 1 flag |
| `-processheap` | `0x4aee7046` | `DEAD` | `-` | Removed Source 1 heap workaround |
| `-nod3d9ex` | `0xcfc84af0` | `DEAD` | `-` | DirectX 9 removed |
| `-novr` | `0x4b28ee3d` | `DEAD` | `-` | VR support removed |
| `-noaafonts` | `0x30438bb9` | `DEAD` | `-` | Removed Source 1 font flag |
| `-noforcemaccel` | `0xdc74bb60` | `DEAD` | `-` | Removed Source 1 Win32 mouse flag |
| `-noforcemparms` | `0x789c7421` | `DEAD` | `-` | Removed Source 1 Win32 mouse flag |
| `-noforcemspd` | `0x8653ba65` | `DEAD` | `-` | Removed Source 1 Win32 mouse flag |
| `-refresh` | `0xa488444c` | `DEAD` | `-` | Removed Source 1 refresh flag |
| `-freq` | `0x6a67287b` | `DEAD` | `-` | Removed Source 1 refresh flag |
| `-tempcontent` | `0xa751a882` | `DEAD` | `-` | Removed search-path hook |
| `-prewarm` | `0xabf2a31d` | `DEAD` | `-` | Replaced (default on unless `-noprewarm`) |
| `+map_enable_background_maps 0` | `-` | `DEAD` | `-` | Removed; use `r_dashboard_render_quality 0`, `panorama_disable_blur 1`, `r_dota_disable_portrait_world_renderer 1` |
