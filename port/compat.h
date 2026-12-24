// Glue so Chocolate Doom's newer music code builds against doomgeneric's headers.
#ifndef COMPAT_H
#define COMPAT_H
#define PACKED_STRUCT(...) struct __VA_ARGS__ __attribute__((packed))
#define SDL_SwapBE16(x) __builtin_bswap16(x)
#define SDL_SwapBE32(x) __builtin_bswap32(x)
#define M_fopen fopen
#define M_remove remove
extern char *snd_dmxoption;
typedef enum { opl_doom1_1_666, opl_doom2_1_666, opl_doom_1_9 } opl_driver_ver_t;
void I_SetOPLDriverVer(opl_driver_ver_t ver);
#endif
