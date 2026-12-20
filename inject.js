(() => {
    function set_elem_text(elem, text) {
        let span = elem.firstElementChild;
        if (!span || span.tagName !== 'SPAN') {
            span = document.createElement('span');
            span.setAttribute('translate', 'no');
            elem.replaceChildren(span);
        }
        span.textContent = text;
    }

    function update_playbackRate(playbackRate) {
        const video = video_instance();
        if (video) {
            set_elem_text(button_playbackrate, `${video.playbackRate.toFixed(2)}x`);

            if (video.playbackRate === playbackRate) {
                button_playbackrate.style.color = '#ff8983';
            } else {
                button_playbackrate.style.color = '#eee';
            }

            button_playbackrate.style.display = 'inline-block';
        } else {
            button_playbackrate.style.display = 'none';
        }
    }

    function hide_playbackRate() {
        button_playbackrate.style.display = 'none';
    }

    function update_latency(latency, isAtLiveHead) {
        if (isAtLiveHead) {
            set_elem_text(button_latency, `${latency.toFixed(2)}s`);
        } else {
            set_elem_text(button_latency, '(DVR)');
        }

        button_latency.style.display = 'inline-block';
    }

    function hide_latency() {
        button_latency.style.display = 'none';
    }

    function update_health(health, enabled, smoothThreathold) {
        set_elem_text(button_health, `${health.toFixed(2)}s`);

        if (enabled && health >= smoothThreathold) {
            button_health.style.color = '#ff8983';
        } else {
            button_health.style.color = '#eee';
        }

        button_health.style.display = 'inline-block';
    }

    function hide_health() {
        button_health.style.display = 'none';
    }

    function update_estimation(seekableEnd, current, isAtLiveHead) {
        addWithLimit(seekableEnds, seekableEnd);
        const streamHasProbablyEnded = allElementsEqual(seekableEnds);
        const video = video_instance();
        const estimated_seconds = (seekableEnd - current) / (streamHasProbablyEnded ? video.playbackRate : video.playbackRate - 1.0);
        if (!isAtLiveHead && isFinite(estimated_seconds)) {
            const estimated_time = new Date(Date.now() + estimated_seconds * 1000.0).toLocaleTimeString();
            set_elem_text(button_estimation, `(${estimated_time})`);
            button_estimation.style.display = 'inline-block';
        } else {
            button_estimation.style.display = 'none';
        }
    }

    function hide_estimation() {
        button_estimation.style.display = 'none';
    }

    function update_current(current, seekableEnd, isAtLiveHead, videoId) {
        const current_time = isFinite(current) ? format_time(current) : '--:--';

        if (isAtLiveHead) {
            set_elem_text(button_current, current_time);
        } else {
            const seekableEnd_time = isFinite(seekableEnd) ? format_time(seekableEnd) : '--:--';
            set_elem_text(button_current, `${current_time} / ${seekableEnd_time}`);
        }

        const current_time_url = addParamsToUrl('https://www.youtube.com/watch', { v: videoId, t: format_time_hms(current) });
        button_current.setAttribute('current', `${current_time_url}#\n${current_time}`);

        button_current.style.display = 'inline-block';
    }

    function hide_current() {
        button_current.style.display = 'none';
    }

    function set_playbackRate(playbackRate, health, smooth, smoothThreathold, isAtLiveHead) {
        const currentPlayerRate = typeof player?.getPlaybackRate === 'function' ? player.getPlaybackRate() : 1.0;
        if (currentPlayerRate === 1.0) { // Keep the playback rate if it has been manually changed.
            const newPlaybackRate = calc_playbackRate(playbackRate, health, smooth, smoothThreathold, isAtLiveHead);
            const video = video_instance();
            if (video && video?.playbackRate !== newPlaybackRate) {
                video.setAttribute('_live_catch_up', 'true');
                video.playbackRate = newPlaybackRate;
            }
        }
    }

    function calc_playbackRate(playbackRate, health, smooth, smoothThreathold, isAtLiveHead) {
        if (smooth) {
            if (health < smoothThreathold) {
                return 1.0;
            } else {
                return playbackRate;
            }
        } else {
            if (isAtLiveHead) {
                return 1.0;
            } else {
                return playbackRate;
            }
        }
    }

    function reset_playbackRate() {
        const video = video_instance();
        if (video && player && video.getAttribute('_live_catch_up') === 'true') {
            const newPlaybackRate = typeof player.getPlaybackRate === 'function' ? player.getPlaybackRate() : 1.0;
            if (video.playbackRate !== newPlaybackRate) {
                video.setAttribute('_live_catch_up', 'false');
                video.playbackRate = newPlaybackRate;
            }
        }
    }

    function calc_threathold() {
        if (player) {
            return (player.getVideoStats?.()?.segduration ?? calc_segduration());
        } else {
            return 5.0;
        }
    }

    function calc_segduration() {
        if (player) {
            const latencyClass = player.getPlayerResponse?.()?.videoDetails?.latencyClass ?? 'MDE_STREAM_OPTIMIZATIONS_RENDERER_LATENCY_UNKNOWN';
            switch (latencyClass) {
                case 'MDE_STREAM_OPTIMIZATIONS_RENDERER_LATENCY_ULTRA_LOW':
                    return 1.0;
                case 'MDE_STREAM_OPTIMIZATIONS_RENDERER_LATENCY_LOW':
                    return 2.0;
                default:
                    return 5.0;
            }
        } else {
            return 5.0;
        }
    }

    function onPlaybackRateChange() {
        document.dispatchEvent(new CustomEvent('_live_catch_up_onPlaybackRateChange'));
    }

    function skip_if_over_threathold(latency, skipThreathold) {
        if (player && latency >= skipThreathold) {
            const isPlaying = player.getPlayerStateObject
                ? player.getPlayerStateObject()?.isPlaying
                : player.getPlayerState?.() === 1;
            if (isPlaying) {
                player.seekToLiveHead?.();
                player.playVideo?.();
            }
        }
    }

    function find_player() {
        const moviePlayer = document.getElementById("movie_player") || document.querySelector(".html5-video-player");
        if (moviePlayer) {
            player = moviePlayer;
            return player;
        }
        if (player && !player.isConnected) {
            player = null;
        }
        return player;
    }

    function video_instance() {
        const p = find_player();
        const mainVideo = p?.querySelector('video.html5-main-video') || p?.querySelector('video');
        if (mainVideo && mainVideo !== video) {
            video = mainVideo;
            if (!video.dataset._liveCatchUpBound) {
                video.dataset._liveCatchUpBound = 'true';
                video.addEventListener('ratechange', onPlaybackRateChange);
            }
        } else if (video && !video.isConnected) {
            video = null;
        }
        return video;
    }

    function get_video_buffer_health(v) {
        if (!v || !v.buffered || v.buffered.length === 0) return NaN;
        const t = v.currentTime;
        for (let i = 0; i < v.buffered.length; i++) {
            if (v.buffered.start(i) <= t + 0.5 && t <= v.buffered.end(i)) {
                return Math.max(0, v.buffered.end(i) - t);
            }
        }
        return Math.max(0, v.buffered.end(v.buffered.length - 1) - t);
    }

    function get_video_seekable_end(v) {
        if (!v || !v.seekable || v.seekable.length === 0) return NaN;
        return v.seekable.end(v.seekable.length - 1);
    }

    function calc_latency(stats_for_nerds, progress_state, seekableEnd, current) {
        const rawLatency = Number.parseFloat(stats_for_nerds?.live_latency_secs);
        if (Number.isFinite(rawLatency) && rawLatency > 0) {
            return rawLatency;
        }
        const ingestion = Number(progress_state?.ingestionTime);
        if (Number.isFinite(ingestion) && ingestion > 1e9) {
            const ingestionSec = ingestion > 1e12 ? ingestion / 1000 : ingestion;
            const est = Date.now() / 1000 - ingestionSec;
            if (Number.isFinite(est) && est >= 0 && est < 86400) {
                return est;
            }
        }
        if (Number.isFinite(seekableEnd) && Number.isFinite(current)) {
            const diff = Math.max(0, seekableEnd - current);
            if (diff > 0) return diff;
        }
        return Number.isFinite(rawLatency) ? rawLatency : 0;
    }

    function is_live_stream(p, stats_for_nerds, progress_state, v) {
        if (stats_for_nerds) {
            if (stats_for_nerds.live_latency_style === '') return true;
            if (stats_for_nerds.live_latency_secs != null && Number.isFinite(Number.parseFloat(stats_for_nerds.live_latency_secs))) return true;
        }
        if (p?.getVideoData?.()?.isLive === true) return true;
        if (p?.getPlayerResponse?.()?.videoDetails?.isLive === true) return true;
        if (progress_state && progress_state.isAtLiveHead !== undefined && Number.isFinite(progress_state.seekableEnd) && progress_state.seekableEnd > 0) {
            if (p?.getDuration?.() === 0 || document.querySelector('.ytp-live-badge, .ytm-time-display-live, .live-badge-text')) {
                return true;
            }
        }
        if (v && v.duration === Infinity) return true;
        return false;
    }

    function format_time(seconds) {
        const hs = Math.floor(seconds / 3600.0);
        const ms = Math.floor((seconds % 3600) / 60.0);
        const ss = Math.floor(seconds % 60);

        const h = hs > 0 ? `${String(hs)}:` : '';
        const m = String(ms).padStart(hs > 0 ? 2 : 1, '0');
        const s = String(ss).padStart(2, '0');

        return `${h}${m}:${s}`;
    }

    function format_time_hms(seconds) {
        const hs = Math.floor(seconds / 3600.0);
        const ms = Math.floor((seconds % 3600) / 60.0);
        const ss = Math.floor(seconds % 60);

        const h = hs > 0 ? `${String(hs)}h` : '';
        const m = String(ms).padStart(hs > 0 ? 2 : 1, '0');
        const s = String(ss).padStart(2, '0');

        return `${h}${m}m${s}s`;
    }

    function addWithLimit(arr, newElement, limit = 5) {
        arr.push(newElement);
        if (arr.length > limit) {
            arr.splice(0, arr.length - limit);
        }
        return arr;
    }

    function allElementsEqual(arr, limit = 5) {
        if (arr.length < limit) return false;
        return arr.every(el => el === arr[0]);
    }

    function addParamsToUrl(url, params) {
        const urlObj = new URL(url);
        for (const [key, value] of Object.entries(params)) {
            urlObj.searchParams.set(key, value);
        }
        return urlObj.toString();
    }

    function create_elem(elem_name, elem_classes) {
        const elem = document.createElement(elem_name);
        elem.classList.add(...elem_classes);
        elem.style.display = 'none';
        elem.style.cursor = 'default';
        elem.style.textAlign = 'center';
        elem.style.width = 'auto';
        elem.style.height = 'auto';
        elem.style.color = '#eee';
        elem.style.fontWeight = 'normal';
        elem.style.paddingLeft = '8px';
        elem.style.paddingRight = '8px';
        return elem;
    }

    const button_playbackrate = create_elem('button', ['_live_catch_up_playbackrate', 'ytp-button']);

    const button_latency = create_elem('button', ['_live_catch_up_latency', 'ytp-button']);

    const button_health = create_elem('button', ['_live_catch_up_health', 'ytp-button']);

    const button_estimation = create_elem('button', ['_live_catch_up_estimation', 'ytp-button']);

    const msg_current = create_elem('button', ['_live_catch_up_msg_current', 'ytp-button']);
    set_elem_text(msg_current, 'Copied!');
    msg_current.style.position = 'fixed';

    const button_current = create_elem('button', ['_live_catch_up_current', 'ytp-button']);
    button_current.addEventListener('click', () => {
        navigator.clipboard.writeText(button_current.getAttribute('current'));

        msg_current.style.translate = '-32px -16px';
        msg_current.style.display = 'inline-block';

        clearTimeout(msg_current_timeout);
        msg_current_timeout = setTimeout(() => {
            msg_current.style.display = 'none';
        }, 4000);
    });

    const ui_buttons = [button_playbackrate, button_latency, button_health, button_current, msg_current, button_estimation];
    const mobile_overlay = document.createElement('div');
    mobile_overlay.className = '_live_catch_up_mobile_overlay';
    mobile_overlay.style.cssText = 'position:absolute;top:8px;left:8px;z-index:2147483647;display:none;align-items:center;gap:2px;padding:2px 6px;border-radius:4px;background:rgba(0,0,0,0.65);font-size:12px;line-height:1.4;pointer-events:none;';
    let ui_mode = null; // 'desktop' | 'mobile' | null

    function attach_ui(p) {
        const host = p || video_instance()?.parentElement;
        if (!host) return;

        // Check if desktop UI is available and already attached
        if (ui_mode === 'desktop' && button_playbackrate.isConnected) {
            return;
        }

        const time_display = document.getElementsByTagName('player-time-display')?.[0];
        let area;
        let button_live_badge;
        if (time_display) { // new-style YouTube embedded player
            area = time_display.querySelector('div.ytwPlayerTimeDisplayLiveDot');
            button_live_badge = time_display.querySelector('div.ytwPlayerTimeDisplayLiveDot > div');
        } else {
            area = host.querySelector('div.ytp-time-display:has(button.ytp-live-badge) div.ytp-time-wrapper');
            button_live_badge = host.querySelector('button.ytp-live-badge');
        }

        if (area && button_live_badge) {
            if (mobile_overlay.parentNode) {
                mobile_overlay.remove();
            }
            for (const elem of ui_buttons) {
                elem.style.background = '';
                elem.style.border = '';
                elem.style.fontSize = '';
                elem.style.pointerEvents = '';
            }
            let prev = undefined;
            for (const elem of [button_live_badge, ...ui_buttons].reverse()) {
                area.insertBefore(elem, prev);
                prev = elem;
            }
            ui_mode = 'desktop';
            return;
        }

        // Mobile (m.youtube.com) or fallback overlay inside player
        if (ui_mode === 'mobile' && mobile_overlay.parentNode === host) {
            return;
        }
        for (const elem of ui_buttons) {
            elem.style.background = 'transparent';
            elem.style.border = 'none';
            elem.style.fontSize = '12px';
            elem.style.paddingLeft = '4px';
            elem.style.paddingRight = '4px';
            elem.style.pointerEvents = elem === button_current ? 'auto' : 'none';
            mobile_overlay.appendChild(elem);
        }
        if (getComputedStyle(host).position === 'static') {
            host.style.position = 'relative';
        }
        host.appendChild(mobile_overlay);
        ui_mode = 'mobile';
    }

    function update_mobile_overlay_visibility() {
        if (ui_mode !== 'mobile') return;
        const anyVisible = ui_buttons.some(el => el !== msg_current && el.style.display !== 'none');
        mobile_overlay.style.display = anyVisible ? 'flex' : 'none';
    }

    let player;
    let video;
    let interval;
    let interval_count = 0;
    let seekableEnds = [];
    let msg_current_timeout;
    let showCurrent;

    document.addEventListener('_live_catch_up_load_settings', e => {
        const settings = e.detail;
        clearInterval(interval);
        showCurrent = settings.showCurrent;
        if (settings.enabled || settings.skip || settings.showPlaybackRate || settings.showLatency || settings.showHealth || settings.showEstimation || settings.showCurrent) {
            interval = setInterval(() => {
                const p = find_player();
                const v = video_instance();
                if (!p && !v) return;

                attach_ui(p);

                const stats_for_nerds = typeof p?.getStatsForNerds === 'function' ? p.getStatsForNerds() : null;
                const progress_state = typeof p?.getProgressState === 'function' ? p.getProgressState() : null;

                if (is_live_stream(p, stats_for_nerds, progress_state, v)) {
                    const current = Number.isFinite(progress_state?.current) ? progress_state.current : (v ? v.currentTime : NaN);
                    const seekableEnd = Number.isFinite(progress_state?.seekableEnd) ? progress_state.seekableEnd : get_video_seekable_end(v);
                    const latency = calc_latency(stats_for_nerds, progress_state, seekableEnd, current);
                    const rawHealth = Number.parseFloat(stats_for_nerds?.buffer_health_seconds);
                    const health = Number.isFinite(rawHealth) ? rawHealth : get_video_buffer_health(v);
                    const isAtLiveHead = typeof progress_state?.isAtLiveHead === 'boolean' ? progress_state.isAtLiveHead : (Number.isFinite(latency) ? latency <= 2.5 : true);
                    const smoothThreathold = settings.smoothAuto ? calc_threathold() * 2 : settings.smoothThreathold;

                    if (settings.enabled) {
                        set_playbackRate(settings.playbackRate, health, settings.smooth, smoothThreathold, isAtLiveHead);
                    } else {
                        reset_playbackRate();
                    }

                    if (settings.skip && Number.isFinite(seekableEnd) && Number.isFinite(current)) {
                        skip_if_over_threathold(seekableEnd - current, settings.skipThreathold);
                    }

                    const want_update = interval_count++ % 4 === 0;
                    settings.showPlaybackRate ? update_playbackRate(settings.playbackRate) : hide_playbackRate();
                    settings.showLatency ? (want_update && Number.isFinite(latency) && update_latency(latency, isAtLiveHead)) : hide_latency();
                    settings.showHealth ? (want_update && Number.isFinite(health) && update_health(health, settings.enabled, smoothThreathold)) : hide_health();
                    settings.showEstimation ? (want_update && Number.isFinite(seekableEnd) && Number.isFinite(current) && update_estimation(seekableEnd, current, isAtLiveHead)) : hide_estimation();
                    settings.showCurrent ? update_current(current, seekableEnd, isAtLiveHead, p?.getVideoData?.()?.video_id) : hide_current();
                    update_mobile_overlay_visibility();
                } else {
                    hide_playbackRate();
                    hide_latency();
                    hide_health();
                    hide_estimation();
                    hide_current();
                    update_mobile_overlay_visibility();
                }
            }, 250);
        } else {
            reset_playbackRate();
            hide_playbackRate();
            hide_latency();
            hide_health();
            hide_estimation();
            hide_current();
            update_mobile_overlay_visibility();
        }
    });

    document.addEventListener('_live_catch_up_reset_playback_rate', () => {
        reset_playbackRate();
    });

    const detect_interval = setInterval(() => {
        const p = find_player();
        const v = video_instance();
        if (!p && !v) return;

        clearInterval(detect_interval);

        attach_ui(p);

        document.dispatchEvent(new CustomEvent('_live_catch_up_init'));
    }, 500);
})();