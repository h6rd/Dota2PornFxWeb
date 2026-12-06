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
| `-vconsole` | `0x45cb5cb0` | `ALIVE` | `libengine2.so`, `libvconcomm.so` | Enable external VConsole2 listener |
| `-con_logfile <file>` | `0x499c6bd0` | `ALIVE` | `libengine2.so` | Write console output to file |
| `-consolelog` | `0x99463093` | `ALIVE` | `libengine2.so` | Enable console logging |
| `-nojoy` | `0x2cfcfd1c` | `ALIVE` | `libinputsystem.so`, `libpanorama.so` | Disable joystick/controller polling |
| `-forcenovsync` | `0x3df6052e` | `ALIVE` | `libengine2.so` | Force VSync off on startup |
| `-novsync` | `0x98b0ff44` | `ALIVE` | `libengine2.so` | Disable VSync at engine init |
| `-vsync` | `0xa4f9429f` | `ALIVE` | `libengine2.so` | Enable VSync at engine init |
| `-prewarm_panorama` | `0x9511255e` | `ALIVE` | `libclient.so` | Pre-warm UI panels on startup (reduces first-open lag in shop/scoreboard/armory) |
| `-noprewarm` | `0x22b5bf82` | `ALIVE` | `libclient.so` | Disable default asset prewarming (faster launch, more in-game stutters) |
| `-favor_consistent_framerate` | `0x43c83042` | `ALIVE` | `libengine2.so` | Prefer steadier frame pacing |
| `-skip_download_player_info` | `0xb5f9738e` | `ALIVE` | `libclient.so` | Skip downloading extra player profile data in menus |
| `-nohltv` | `0x7ba87a01` | `ALIVE` | `libengine2.so` | Disable SourceTV |
| `-threads <N>` | `0x953773af` | `ALIVE` | `libengine2.so`, `libtier0.so` | Set worker thread count (`physical cores + 1` on non-hybrid CPUs, e.g. `7` for 6-core, `9` for 8-core) |
| `-language <lang>` | `0xbe3fbfe8` | `ALIVE` | `libengine2.so`, `liblocalize.so` | Override game language (e.g. `-language english`, `-language russian`) |
| `-high` | `0xebc90c32` | `ALIVE` | `libengine2.so` | Raise OS process priority (mainly Windows) |
| `-low` | `0x2625107b` | `ALIVE` | `libengine2.so` | Lower OS process priority |
| `-mainthreadpriority <N>` | `0xd27b9b76` | `ALIVE` | `libengine2.so` | Override main thread priority (`-2..2`) |
| `-set_power_qos_disable` | `0xcf571fda` | `ALIVE` | `libengine2.so` | Disable Windows 11 EcoQoS throttling on hybrid CPUs (Windows only) |
| `-r_max_device_threads 32` | `0x99f92ccb` | `WIN DX11` | `rendersystemdx11.dll` | Raise DX11 render thread limit (Windows DX11 only; absent in Vulkan) |
| `-sdlaudiodriver <drv>` | `0xe8f3ccd5` | `ALIVE` | `libsoundsystem.so` | Select SDL3 audio backend on Linux (`pipewire`, `pulseaudio`, `alsa`) |
| `-reflex` | `0x9d81ae84` | `ALIVE` | `librendersystemvulkan.so` | Force-enable NVIDIA Reflex |
| `-noreflex` | `0x5c4abdcb` | `ALIVE` | `librendersystemvulkan.so` | Force-disable NVIDIA Reflex |
| `-antilag` | `0x2d532cd4` | `ALIVE` | `librendersystemvulkan.so` | Force-enable AMD Anti-Lag 2 |
| `-noantilag` | `0xa9c5fe23` | `ALIVE` | `librendersystemvulkan.so` | Force-disable AMD Anti-Lag 2 |
| `-fullscreen` | `0xc0b04b32` | `ALIVE` | `libengine2.so` | Request exclusive fullscreen mode |
| `-coop_fullscreen` | `0xc0a2f67c` | `ALIVE` | `libengine2.so` | Request borderless cooperative fullscreen mode |
| `-force_allow_excl_fullscreen` | `0x03f4cb64` | `ALIVE` | `libclient.so`, `libserver.so` | Force-enable exclusive fullscreen option in UI |
| `-force_allow_coop_fullscreen` | `0x736142f6` | `ALIVE` | `libclient.so` | Force-enable cooperative fullscreen option in UI |
| `-sw` | `0x2579960a` | `ALIVE` | `libengine2.so` | Start in windowed mode |
| `-noborder` | `0x051a5288` | `ALIVE` | `libengine2.so` | Borderless window |
| `-w <px>` / `-width <px>` | `0x60011611` / `0x89ea1a5b` | `ALIVE` | `libengine2.so` | Set render width |
| `-h <px>` / `-height <px>` | `0x472745af` / `0x11b910f7` | `ALIVE` | `libengine2.so` | Set render height |
| `-sdl_displayindex <N>` | `0x3ab27069` | `ALIVE` | `librendersystemempty.so`, `librendersystemvulkan.so` | Select target display index |
| `-highdpi` | `0x0c737ee9` | `ALIVE` | `libengine2.so` | Enable high-DPI scaling support |
| `-autoconfig` | `0xd65b9c4c` | `ALIVE` | `librendersystemempty.so`, `librendersystemvulkan.so` | Reset video settings to hardware defaults |
| `-autoconfig_level <0..3>` | `0x770cc6c9` | `ALIVE` | `libclient.so`, `librendersystemempty.so`, `librendersystemvulkan.so` | Set hardware autoconfig preset level |
| `-safe` | `0x8b95e8f7` | `ALIVE` | `libscenesystem.so` | Launch with safe rendering defaults |
| `-nobreakpad` | `0xd8a5d350` | `ALIVE` | `libengine2.so` | Disable Breakpad crash handler |
| `-nowatchdog` | `0x20f31ccf` | `ALIVE` | `libtier0.so` | Disable engine hang watchdog timer |
| `-noassert` | `0x3fa81eb1` | `ALIVE` | `librendersystemvulkan.so`, `libtier0.so` | Disable debug assertion prompts |
| `-nosound` | `0xdb1f7d7c` | `ALIVE` | `libengine2.so`, `libsoundsystem.so` | Disable audio subsystem |
| `-addon <name>` | `0x4ebeac3f` | `ALIVE` | `libengine2.so` | Load workshop/custom addon |
| `-override_vpk` | `0x764051a4` | `ALIVE` | `libclient.so` | Legacy VPK override flag (blocked in retail matchmaking) |
| `-gamestateintegration` | `0x81821be5` | `ALIVE` | `libclient.so` | Enable Game State Integration |
| `-dev` | `0x2237a36d` | `ALIVE` | `libclient.so`, `libengine2.so`, `libvconcomm.so` | Enable developer mode logging |
| `-worldwide` | `0x5f246f4e` | `ALIVE` | `libengine2.so` | Launch Worldwide client |
| `-perfectworld` | `0xcdbd1292` | `ALIVE` | `libclient.so`, `libengine2.so`, `liblocalize.so`, `libnetworksystem.so` | Launch Perfect World client |
| `-vulkan_disable_steam_shader_cache` | `0xcbb25ea1` | `ALIVE` | `librendersystemvulkan.so` | Disable Steam Fossilize Vulkan shader cache (troubleshooting) |
| `-vulkan_disable_graphics_pipeline_library` | `0xe2109cbc` | `ALIVE` | `librendersystemvulkan.so` | Disable `VK_EXT_graphics_pipeline_library` (driver troubleshooting) |
| `-vulkan_disable_dontinline` | `0x09b96884` | `ALIVE` | `librendersystemvulkan.so` | Vulkan shader compiler diagnostic flag |
| `-shaderdebugging` | `0x5d844ad9` | `ALIVE` | `libmaterialsystem2.so`, `librendersystemvulkan.so` | Enable Vulkan shader debugging |

## Console commands

### Performance, latency & multithreading

| Command | Module | Default | Description |
| :--- | :--- | :---: | :--- |
| `con_enable 1` | `libengine2.so` | `0` | Enable developer console |
| `log_flags InputService +donotecho` | `libtier0.so` | `-` | Suppress InputService console log spam |
| `fps_max <N>` | `libengine2.so` | `120` | In-game FPS cap (`0` = uncapped; slightly below monitor Hz if using FreeSync/G-Sync) |
| `fps_max_ui <N>` | `libengine2.so` | `0` | Main menu FPS cap (e.g. `60`-`120` to reduce idle GPU load) |
| `r_low_latency <0\|1\|2>` | `librendersystemvulkan.so` | `1` | NVIDIA Reflex / AMD Anti-Lag 2 (`0` off, `1` on, `2` Reflex + Boost on NVIDIA) |
| `engine_low_latency_sleep_after_client_tick 1` | `libengine2.so` | `0` | Move low-latency sleep after client tick (active when `r_low_latency` > 0) |
| `r_experimental_lag_limiter 0` | `libengine2.so` | `0` | VSync lag limiter (keep `0` when VSync is off) |
| `engine_accurate_input_processing_delta_time 1` | `libengine2.so` | `0` | Use elapsed delta time for input across multiple ticks per frame |
| `cl_interp_parallel 1` | `libclient.so` | `0` | Parallelize entity interpolation across CPU threads |
| `cl_pred_parallel_postnetwork 1` | `libclient.so` | `0` | Parallelize post-network client prediction |
| `r_ui_update_parallel_with_server 1` | `libengine2.so` | `0` | Update UI in parallel with server tick |
| `dota_particle_parallel_prerender 1` | `libclient.so` | `1` | Parallel particle pre-render pass |
| `r_threaded_particles 1` | `libparticles.so` | `1` | Multithreaded particle simulation |
| `r_threaded_particle_creation 1` | `libparticles.so` | `1` | Multithreaded particle creation |
| `r_threaded_scene_object_update 1` | `libclient.so` | `1` | Multithreaded scene object updates |
| `engine_no_focus_sleep <ms>` | `libengine2.so` | `20` | Sleep delay while alt-tabbed (`0` to keep full FPS in background) |
| `engine_allow_multiple_ticks_per_frame 1` | `libengine2.so` | `1` | Allow processing multiple client ticks per render frame |
| `engine_frametime_warnings_enable 0` | `libengine2.so` | `1` | Disable long-frame warning tracking |
| `filesystem_buffer_size 65536` | `libfilesystem_stdio.so` | `0` | File I/O read buffer size in bytes |

### Main menu & UI

| Command | Module | Default | Description |
| :--- | :--- | :---: | :--- |
| `r_dashboard_render_quality 0` | `libclient.so` | `1` | Lower dashboard render quality |
| `panorama_disable_blur 1` | `libpanorama.so` | `0` | Disable menu/HUD blur |
| `panorama_disable_box_shadow 1` | `libpanorama.so` | `0` | Disable UI box shadows |
| `panorama_disable_draw_text_shadow 1` | `libpanorama.so` | `0` | Disable UI text shadows |
| `panorama_worldpanel_update_culling 1` | `libclient.so` | `0` | Cull updates for distant 3D UI panels |
| `panorama_transition_time_factor 0.25` | `libpanorama.so` | `1` | Speed up UI transition animations (default `1`) |
| `r_dota_disable_portrait_world_renderer 1` | `libclient.so` | `0` | Disable 3D hero previews in menus/Armory for higher menu FPS |
| `dota_portrait_animate 0` | `libclient.so` | `1` | Disable animated 3D hero portrait in HUD |
| `dota_join_regional_chat_channel 0` | `libclient.so` | `0` | Do not auto-join regional chat on startup |
| `dota_join_new_player_chat_channel 0` | `libclient.so` | `0` | Do not auto-join new player chat on startup |
| `dota_chat_disable_refresh_user_list 1` | `libclient.so` | `0` | Stop refreshing chat channel user list |
| `dota_hud_contextual_tips_disable 1` | `libclient.so` | `0` | Disable contextual HUD tips |

### Rendering, textures & VRAM

| Command | Module | Default | Description |
| :--- | :--- | :---: | :--- |
| `mat_viewportscale <0.4..1.0>` | `libclient.so` | `1` | 3D render resolution scale (`1` = native 100%) |
| `r_dota_fsr_upsample <0\|1>` | `libclient.so` | `0` | AMD FidelityFX Super Resolution (when `mat_viewportscale` < 1) |
| `r_fullscreen_gamma <val>` | `librendersystemvulkan.so` | `2.2` | Fullscreen brightness/gamma |
| `r_texture_pool_size <MB>` | `librendersystemvulkan.so` | `1600` | Texture streaming pool size (`2048`-`2560` for 6 GB VRAM, `3072`-`4096` for 8+ GB) |
| `r_allow_low_gpu_memory_mode <0\|1>` | `librendersystemvulkan.so` | `1` | Low VRAM mode (`1` for <= 3 GB VRAM / iGPU, `0` for 4+ GB VRAM) |
| `vulkan_pipeline_cache_max_size_mb 4096` | `librendersystemvulkan.so` | `4096` | Max Vulkan pipeline cache size in MB (keep at `4096` to avoid shader eviction) |
| `r_texture_stream_mip_bias <0\|1\|2>` | `librendersystemvulkan.so` | `0` | Texture quality (`0` High, `1` Medium, `2` Low) |
| `r_texturefilteringquality <0..5>` | `librendersystemvulkan.so` | `1` | Texture filtering (`0` Bilinear, `1` Trilinear, `3` 4x AF, `5` 16x AF) |
| `r_dota_normal_maps 0` | `libclient.so` | `1` | Disable terrain/unit normal maps |

### Particles & ragdolls

| Command | Module | Default | Description |
| :--- | :--- | :---: | :--- |
| `cl_particle_fallback_base <0..4>` | `libparticles.so` | `0` | Particle detail fallback (`0` ultra, `2` balanced, `4` aggressive) |
| `cl_particle_fallback_multiplier 4` | `libparticles.so` | `0` | Scale particle fallback in dense teamfights |
| `cl_particle_sim_fallback_base_multiplier 5` | `libparticles.so` | `5` | Particle simulation fallback multiplier under load |
| `cl_particle_sim_fallback_threshold_ms 4` | `libparticles.so` | `6` | Frame time threshold (ms) to trigger particle sim fallback |
| `cl_aggregate_particles 1` | `libparticles.so` | `0` | Batch particle draw calls |
| `r_particle_max_detail_level 1` | `libparticles.so` | `3` | Max particle detail level (`0`-`3`) |
| `r_particle_max_texture_layers 2` | `libparticles.so` | `-1` | Limit particle texture layers |
| `r_RainParticleDensity 0` | `libclient.so` | `1` | Disable rain weather particles |
| `dota_allow_clientside_particles 1` | `libclient.so` | `1` | Keep `1` in matchmaking to preserve spell AoE indicators |
| `cl_ragdoll_limit 4` | `libclient.so` | `20` | Limit corpse ragdolls in fights |

### Lighting, shadows & culling

| Command | Module | Default | Description |
| :--- | :--- | :---: | :--- |
| `dota_disable_particle_lights 1` | `libclient.so` | `0` | Disable dynamic lights from spell particles |
| `cl_retire_low_priority_lights 1` | `libclient.so` | `0` | Allow retiring low-priority dynamic lights under load |
| `r_dota_local_light_compute 0` | `libclient.so` | `0` | Disable compute pass for local lights |
| `cl_globallight_shadow_mode 0` | `libclient.so` | `2` | Global map shadows (`0` off, `1` med, `2` high) |
| `csm_viewmodel_shadows 0` | `libscenesystem.so` | `0` | Disable viewmodel CSM shadows |
| `r_dosta_allow_spotlight_shadows 0` | `libclient.so` | `1` | Disable spotlight shadows (spelled `r_dosta_` in the engine) |
| `r_dota_spotlight_shadows_resolution 128` | `libclient.so` | `256` | Spotlight shadow map resolution |
| `r_particle_cables_cast_shadows 0` | `libparticles.so` | `1` | Disable shadow casting from particle ropes/cables |
| `lb_csm_draw_alpha_tested 0` | `libscenesystem.so` | `1` | Skip alpha-tested geometry in CSM shadow pass |
| `lb_csm_draw_translucent 0` | `libscenesystem.so` | `1` | Skip translucent geometry in CSM shadow pass |
| `lb_shadow_texture_height_override 128` | `libscenesystem.so` | `-1` | Override dynamic shadow texture height |
| `lb_shadow_texture_width_override 128` | `libscenesystem.so` | `-1` | Override dynamic shadow texture width |
| `lb_dynamic_shadow_resolution_base 128` | `libscenesystem.so` | `1024` | Base resolution for dynamic shadows |
| `lb_dynamic_shadow_resolution_delay 3` | `libscenesystem.so` | `0.85` | Delay before raising dynamic shadow resolution |
| `lb_barnlight_shadowmap_scale 0.5` | `libscenesystem.so` | `1` | Barnlight shadow map scale |
| `sc_aggregate_gpu_culling 1` | `libscenesystem.so` | `1` | GPU culling for aggregate scene geometry |
| `sc_instanced_mesh_gpu_culling 1` | `libscenesystem.so` | `1` | GPU culling for instanced meshes |

### World & post-processing

| Command | Module | Default | Description |
| :--- | :--- | :---: | :--- |
| `dota_ambient_cloth 0` | `libclient.so` | `1` | Disable ambient cloth simulation |
| `dota_ambient_creatures 0` | `libclient.so` | `1` | Disable ambient map critters |
| `dota_ambient_creatures_pop 0` | `libclient.so` | `0` | Disable ambient creature pop-in |
| `r_dota_allow_wind_on_trees 0` | `libclient.so` | `1` | Disable tree wind animation |
| `r_world_wind_strength 0` | `libworldrenderer.so` | `40` | Set world wind strength to zero |
| `cl_dota_ambient_tree_shake 0` | `libclient.so` | `0` | Disable ambient tree shake |
| `dota_cheap_water 1` | `libclient.so` | `0` | Simplify water rendering |
| `r_grass_quality 0` | `libworldrenderer.so` | `2` | Disable grass |
| `r_dota_allow_parallax_mapping 0` | `libclient.so` | `0` | Disable parallax mapping |
| `sc_clutter_density_full_size 0.04` | `libscenesystem.so` | `0.0075` | Screen-size threshold for full map clutter density |
| `sc_clutter_density_none_size 0.039` | `libscenesystem.so` | `0.0035` | Screen-size threshold below which map clutter is culled |
| `r_dota_bloom_compute_shader 1` | `libclient.so` | `0` | Use compute shader for bloom downsample |
| `r_dota_fxaa 0` | `libclient.so` | `1` | Disable FXAA anti-aliasing |
| `r_depth_of_field 0` | `libclient.so` | `1` | Disable depth of field |
| `r_ssao 0` | `libengine2.so` | `1` | Disable screen-space ambient occlusion |
| `r_deferred_additive_pass 0` | `libclient.so` | `1` | Disable deferred additive lighting pass |
| `r_deferred_simple_light 0` | `libclient.so` | `1` | Disable deferred simple world lighting |
| `r_deferred_specular 0` | `libclient.so` | `1` | Disable specular highlights |
| `r_deferred_specular_bloom 0` | `libclient.so` | `1` | Disable specular bloom |
| `r_deferred_height_fog 0` | `libclient.so` | `1` | Disable height fog |
| `r_dota_allow_desaturate_layers 0` | `libclient.so` | `1` | Remove greyscale filter on death/pause |
| `r_dota_color_correction 0` | `libclient.so` | `1` | Disable map color correction |
| `r_dota_allow_colorwarp 0` | `libclient.so` | `1` | Disable color-warp post-processing pass |
| `r_dota_enabled_3d_skybox_postprocess 0` | `libclient.so` | `1` | Disable 3D skybox post-processing |
| `r_dota_render_2d_skybox 0` | `libclient.so` | `1` | Disable off-map 2D skybox |
| `r_dota_render_3d_skybox 0` | `libclient.so` | `1` | Disable off-map 3D skybox |

### Network & input

| Command | Module | Default | Description |
| :--- | :--- | :---: | :--- |
| `cl_network_quality2 1` | `libclient.so` | `-1` | High-end network mode (set before `rate`/`cl_updaterate`, as changing it resets them) |
| `rate 1000000` | `libengine2.so` | `80000` | Max receive bandwidth in bytes/sec |
| `cl_updaterate 60` | `libclient.so` | `20` | Requested server snapshots/sec (clamped to 30 in matchmaking) |
| `cl_interp_ratio <1\|2>` | `libclient.so` | `2` | Interpolation window (`1` for stable internet, `2` if you have jitter/loss) |
| `cl_poll_network_early 1` | `libengine2.so` | `1` | Poll network socket every render frame instead of per tick |
| `cl_buffer_incoming_net_messages 0` | `libengine2.so` | `0` (`gameinfo.gi`) | Disable extra incoming netchan message buffering |
| `cl_tickpacket_desired_queuelength 0` | `libengine2.so` | `0` | Extra tick packet queue length (increase only on unstable connections) |
| `cl_smooth <0\|1>` | `libclient.so` | `1` | Smooth prediction errors (`0` on clean connection, `1` on packet loss) |
| `input_button_code_is_scan_code_scd 1` | `libengine2.so` | `1` | Bind hotkeys by physical key position (independent of keyboard layout) |
| `dota_mouse_window_lock 1` | `libclient.so` | `1` | Lock mouse cursor inside game window |
| `cl_joystick_enabled 0` | `libinputsystem.so` | `1` | Disable controller input in InputSystem |
| `panorama_joystick_enabled 0` | `libpanorama.so` | `1` | Disable controller input in Panorama UI |

### Audio

| Command | Module | Default | Description |
| :--- | :--- | :---: | :--- |
| `soundsystem_update_async 1` | `libengine2.so` | `1` | Run sound system updates asynchronously |
| `snd_mixahead 0.001` | `libsoundsystem.so` | `0.001` | Audio mixahead buffer in seconds (raise to `0.015`-`0.025` only if sound crackles) |
| `dota_enable_spatial_audio 0` | `libsoundsystem.so` | `1` (`gameinfo.gi`) | Disable spatial audio processing |
| `snd_steamaudio_enable_reverb 0` | `libsoundsystem.so` | `0` | Disable SteamAudio reverb |
| `snd_steamaudio_enable_perspective_correction 0` | `libsteamaudio.so` | `1` (`gameinfo.gi`) | Disable SteamAudio perspective correction |
| `update_voices_low_priority 1` | `libsoundsystem.so` | `0` | Run voice updates at lower thread priority |
| `voice_webrtc_apm 0` | `libengine2.so` | `0` | In-game WebRTC mic processing master toggle |
| `voice_webrtc_ns 0` / `aec 0` / `agc 0` / `hpf 0` | `libengine2.so` | `1` | WebRTC mic noise suppression, echo cancel, auto gain, high-pass filter (disable if using external mic filters like EasyEffects/RNNoise) |

## Outdated / removed

| Flag / Command | `murmur2_hex` | Status | Modules | Notes |
| :--- | :---: | :---: | :---: | :--- |
| `-gl` | `0x7170ffb7` | `DEAD` | `-` | Legacy OpenGL backend removed |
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
| `-windowed` | `0x54523911` | `DEAD` | `-` | Replaced by `-sw` |
| `-nowindowborder` | `0xfac1b7e8` | `DEAD` | `-` | Replaced by `-noborder` / `video.txt` |
| `-nosteamcontroller` | `0xd79688d8` | `DEAD` | `-` | Replaced by `-nojoy` |
| `-sdlvideodriver` | `0x8a3d807c` | `DEAD` | `-` | Use `SDL_VIDEO_DRIVER` env var on Linux |
| `-tempcontent` | `0xa751a882` | `DEAD` | `-` | Removed search-path hook |
| `-prewarm` | `0xabf2a31d` | `DEAD` | `-` | Replaced (default on unless `-noprewarm`) |
| `-no_prewarm` | `0x7906f536` | `DEAD` | `-` | Non-existent variant of `-noprewarm` |
| `-USEALLAVAILABLECORES` | `0xf90058f3` | `DEAD` | `-` | Unreal Engine flag, not Source 2 |
| `+map_enable_background_maps 0` | `-` | `DEAD` | `-` | Removed; use `r_dashboard_render_quality 0`, `panorama_disable_blur 1`, `r_dota_disable_portrait_world_renderer 1` |
| `snd_mix_async` | `-` | `LOCKED` | `libsoundsystem.so` | `FCVAR_DEVELOPMENTONLY \| FCVAR_CHEAT` (default is already `1`) |
| `lb_shadow_map_cull_empty_mixed` | `-` | `LOCKED` | `libscenesystem.so` | `FCVAR_CHEAT` |
| `r_light_flickering_enabled` | `-` | `REPLICATED` | `libclient.so`, `libserver.so` | Server-controlled in matchmaking |
| `cl_frame_perf_sample_buffer_max` | `-` | `REPLICATED` | `libengine2.so` | Server-controlled in matchmaking |
