// Browser side of the engine: input, sound effects, and the calls the page makes.
#include <stdio.h>
#include <string.h>
#include "doomgeneric.h"
#include "doomkeys.h"
#include "doomstat.h"
#include "d_event.h"
#include "i_sound.h"
#include "i_system.h"
#include "i_timer.h"
#include "m_config.h"
#include "m_misc.h"
#include "w_wad.h"
#include "z_zone.h"
#include "deh_str.h"
#include "compat.h"

#define JS(name) __attribute__((import_module("js"), import_name(#name)))
#define WASM(name) __attribute__((export_name(#name)))

JS(now) unsigned js_now(void);
JS(sleep) void js_sleep(unsigned ms);
JS(endoom) void js_endoom(const void *text);
JS(sfx_start) void js_sfx_start(int ch, const void *pcm, int len, int rate, int id, int vol, int sep);
JS(sfx_set) void js_sfx_set(int ch, int vol, int sep);
JS(sfx_stop) void js_sfx_stop(int ch);
JS(sfx_playing) int js_sfx_playing(int ch);

extern int saveStringEnter, mousebuse, mousebstrafe, key_nextweapon, key_prevweapon;
extern boolean menuactive;
extern int messageToPrint, saveSlot;
extern char savegamestrings[10][24];

int use_libsamplerate = 0;
float libsamplerate_scale = 0.65f;


int system(const char *cmd) { return 1; }
void DG_Init(void) {}
void DG_DrawFrame(void) {}
void DG_SleepMs(uint32_t ms) { js_sleep(ms); }
uint32_t DG_GetTicksMs(void) { return js_now(); }
int DG_GetKey(int *pressed, unsigned char *key) { return 0; }   // keys arrive through key()
void DG_SetWindowTitle(const char *title) {}
void port_endoom(byte *text) { js_endoom(text); }

// ---- sound effects

static boolean SfxInit(boolean prefix) { return true; }
static void SfxNop(void) {}
static int SfxLump(sfxinfo_t *s)
{
    char name[16];
    if (s->link) s = s->link;
    M_snprintf(name, sizeof name, "ds%s", DEH_String(s->name));
    return W_GetNumForName(name);
}
static void SfxUpdate(int ch, int vol, int sep) { js_sfx_set(ch, vol, sep); }
static int SfxStart(sfxinfo_t *s, int ch, int vol, int sep)
{
    int lump = s->lumpnum, size = W_LumpLength(lump);
    byte *d = W_CacheLumpNum(lump, PU_STATIC);
    int rate = d[2] | d[3] << 8, len = d[4] | d[5] << 8 | d[6] << 16 | d[7] << 24;

    // DMX format: 8 byte header, then samples with 16 bytes of padding each end
    if (size >= 8 && d[0] == 3 && d[1] == 0 && len <= size - 8 && len > 48)
        js_sfx_start(ch, d + 24, len - 32, rate, lump, vol, sep);
    else
        ch = -1;
    W_ReleaseLumpNum(lump);
    return ch;
}
static void SfxStop(int ch) { js_sfx_stop(ch); }
static boolean SfxPlaying(int ch) { return js_sfx_playing(ch); }

static snddevice_t sfx_devices[] = { SNDDEVICE_SB };
sound_module_t DG_sound_module = {
    sfx_devices, 1, SfxInit, SfxNop, SfxLump, SfxNop, SfxUpdate, SfxStart, SfxStop, SfxPlaying, NULL
};

// ---- calls from the page

WASM(start) void start(int demo)
{
    static char *play[] = { "doom", "-iwad", "/doom1.wad", "-mb", "16", NULL };
    static char *test[] = { "doom", "-iwad", "/doom1.wad", "-mb", "16", "-timedemo", "demo1", NULL };
    if (demo) test[6][4] = '0' + demo;
    I_SetOPLDriverVer(opl_doom_1_9);
    // right button opens doors, wheel changes weapon
    mousebuse = 1;
    mousebstrafe = -1;
    key_nextweapon = 0xf1;
    key_prevweapon = 0xf0;
    doomgeneric_Create(demo ? 7 : 5, demo ? test : play);
}

// Runs at most one frame; returns 1 if the picture may have changed.
WASM(tick) int tick(void)
{
    static int last = -1;
    int t = I_GetTime();
    if (t == last) return 0;
    last = t;
    doomgeneric_Tick();
    return 1;
}
WASM(screen) void *screen(void) { return DG_ScreenBuffer; }

// `game` is the key's meaning while playing, `raw` its meaning in menus.
// Returns the code that was sent, so the page can release the same one.
WASM(press) int press(int game, int raw, int typed)
{
    event_t ev = { ev_keydown, menuactive || saveStringEnter ? raw : game, typed };
    if (ev.data1) D_PostEvent(&ev);
    return ev.data1;
}
WASM(release) void release(int code)
{
    event_t ev = { ev_keyup, code };
    D_PostEvent(&ev);
}
WASM(mouse) void mouse(int buttons, int dx)
{
    event_t ev = { ev_mouse, buttons, dx, 0 };
    D_PostEvent(&ev);
}
// bit 0: menu open, 1: a real game (not a demo) is running, 2: in a level,
// 3: a yes/no message is up, 4: typing a save name, 5: that name is still empty
WASM(state) int state(void)
{
    return !!menuactive | (!!usergame << 1) | ((gamestate == GS_LEVEL) << 2) | (!!messageToPrint << 3)
         | (!!saveStringEnter << 4) | ((saveStringEnter && !savegamestrings[saveSlot][0]) << 5);
}
WASM(save_config) void save_config(void) { M_SaveDefaults(); }
WASM(music_rate) void music_rate(unsigned r) { extern void port_music_rate(unsigned); port_music_rate(r); }
WASM(music) void *music(int n) { extern int16_t *port_music(int); return port_music(n); }
// position/health snapshot, used by the tests
WASM(probe) int probe(int what)
{
    player_t *p = &players[consoleplayer];
    switch (what)
    {
        case 0: return p->mo ? p->mo->x >> 16 : 0;
        case 1: return p->mo ? p->mo->y >> 16 : 0;
        case 2: return p->health;
        case 3: return gamemap;
        case 4: return p->ammo[0];
        case 5: return p->readyweapon;
        case 6: return leveltime;
        case 7: return p->mo ? (int)(p->mo->angle >> 16) : 0;
        case 8: return p->killcount;
        case 9: return gamestate;
    }
    return 0;
}

void *I_Realloc(void *ptr, size_t size)
{
    void *p = realloc(ptr, size);
    if (!p && size) I_Error("I_Realloc: failed on reallocation of %i bytes", (int) size);
    return p;
}
