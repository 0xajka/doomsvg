// OPL "driver": the emulated FM chip plus a timer queue that is advanced by
// however many samples the page asks for. Replaces opl.c and opl_sdl.c.
#include <stdlib.h>
#include "opl.h"
#include "opl3.h"
#include "opl_queue.h"

#define RATE_FRAC 10    // RSM_FRAC in opl3.c

static opl3_chip chip;
static opl_callback_queue_t *queue;
static uint64_t now_us, pause_us;
static int paused;
static unsigned rate = 49716;

opl_init_result_t OPL_Init(unsigned int port_base)
{
    OPL3_Reset(&chip, rate);
    queue = OPL_Queue_Create();
    return OPL_INIT_OPL2;
}
void OPL_Shutdown(void) { if (queue) { OPL_Queue_Destroy(queue); queue = NULL; } }
void OPL_SetSampleRate(unsigned int r) {}
void OPL_WriteRegister(int reg, int value) { OPL3_WriteRegBuffered(&chip, reg, value); }
void OPL_SetCallback(uint64_t us, opl_callback_t cb, void *data)
{
    if (queue) OPL_Queue_Push(queue, cb, data, now_us - pause_us + us);
}
void OPL_AdjustCallbacks(float f) { if (queue) OPL_Queue_AdjustCallbacks(queue, now_us - pause_us, f); }
void OPL_ClearCallbacks(void) { if (queue) OPL_Queue_Clear(queue); }
void OPL_Lock(void) {}
void OPL_Unlock(void) {}
void OPL_SetPaused(int p) { paused = p; }

void OPL_InitRegisters(int opl3)
{
    int r;
    for (r = OPL_REGS_LEVEL; r <= OPL_REGS_LEVEL + OPL_NUM_OPERATORS; ++r) OPL_WriteRegister(r, 0x3f);
    for (r = OPL_REGS_ATTACK; r <= OPL_REGS_WAVEFORM + OPL_NUM_OPERATORS; ++r) OPL_WriteRegister(r, 0);
    for (r = 1; r < OPL_REGS_LEVEL; ++r) OPL_WriteRegister(r, 0);
    OPL_WriteRegister(OPL_REG_WAVEFORM_ENABLE, 0x20);
    OPL_WriteRegister(OPL_REG_FM_MODE, 0x40);
}

void port_music_rate(unsigned r)
{
    rate = r;
    chip.rateratio = (r << RATE_FRAC) / 49716;
}

static int16_t out[2 * 4096];

int16_t *port_music(int n)
{
    int done = 0;
    if (n > 4096) n = 4096;
    while (done < n)
    {
        int chunk = n - done;
        if (queue && !paused && !OPL_Queue_IsEmpty(queue))
        {
            uint64_t next = OPL_Queue_Peek(queue) + pause_us;
            uint64_t wait = next <= now_us ? 0 : ((next - now_us) * rate + OPL_SECOND - 1) / OPL_SECOND;
            if (wait < chunk) chunk = wait;
        }
        if (chunk > 0) OPL3_GenerateStream(&chip, out + done * 2, chunk);
        done += chunk;
        uint64_t us = (uint64_t) chunk * OPL_SECOND / rate;
        now_us += us;
        if (paused) { pause_us += us; continue; }
        // the integer rounding above can land just short of the deadline
        while (queue && !OPL_Queue_IsEmpty(queue) && now_us + 25 >= OPL_Queue_Peek(queue) + pause_us)
        {
            opl_callback_t cb; void *data;
            if (!OPL_Queue_Pop(queue, &cb, &data)) break;
            cb(data);
        }
    }
    return out;
}
