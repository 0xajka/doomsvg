"""Applies the browser changes to pristine doomgeneric / Chocolate Doom files."""
import re,sys
def sub(f,*prs):
    s=open(f,encoding='latin-1').read()
    for a,b in prs:
        assert a in s,(f,a); s=s.replace(a,b)
    open(f,'w',encoding='latin-1').write(s)
e='engine/'
# the screen melt used to block until finished; do one step per tick instead
sub(e+'d_main.c',
('void D_Display (void)\n{','''static boolean wiping;
static int wipestart;

static void D_WipeStep (void)
{
    int nowtime = I_GetTime ();
    int tics = nowtime - wipestart;

    if (tics <= 0)
        return;
    wipestart = nowtime;
    wiping = !wipe_ScreenWipe(wipe_Melt, 0, 0, SCREENWIDTH, SCREENHEIGHT, tics);
    M_Drawer ();
    I_FinishUpdate ();
}

void D_Display (void)
{'''),
('    int				nowtime;\n    int				tics;\n    int				wipestart;\n',''),
('    boolean			done;\n',''),
('''    do
    {
	do
	{
	    nowtime = I_GetTime ();
	    tics = nowtime - wipestart;
            I_Sleep(1);
	} while (tics <= 0);
        
	wipestart = nowtime;
	done = wipe_ScreenWipe(wipe_Melt
			       , 0, 0, SCREENWIDTH, SCREENHEIGHT, tics);
	I_UpdateNoBlit ();
	M_Drawer ();                            // menu is drawn even on top of wipes
	I_FinishUpdate ();                      // page flip or blit buffer
    } while (!done);
''','    wiping = true;\n    D_WipeStep ();\n'),
('    // frame syncronous IO operations\n    I_StartFrame ();','''    if (wiping)
    {
        D_WipeStep ();
        return;
    }

    // frame syncronous IO operations
    I_StartFrame ();'''),
# wasm checks function types on indirect calls
('    I_AtExit((atexit_func_t) G_CheckDemoStatus, true);','    I_AtExit(D_CheckDemoStatusAtExit, true);'),
('static void D_Endoom(void)\n','static void D_CheckDemoStatusAtExit(void)\n{\n    G_CheckDemoStatus();\n}\n\nstatic void D_Endoom(void)\n'),
)
sub(e+'i_sound.c',('#include <SDL_mixer.h>',''))
sub(e+'i_endoom.c',('#ifdef ORIGCODE\n    unsigned char','    extern void port_endoom(byte *); port_endoom(endoom_data);\n#ifdef ORIGCODE\n    unsigned char'))
# canvas wants RGBA with opaque alpha
sub(e+'i_video.c',('s_Fb.blue.offset = 0;','s_Fb.blue.offset = 16;'),('s_Fb.red.offset = 16;','s_Fb.red.offset = 0;'),
('(c.b << s_Fb.blue.offset);','(c.b << s_Fb.blue.offset) | 0xff000000u;'))
sub(e+'g_game.c',('int             vanilla_savegame_limit = 1;','int             vanilla_savegame_limit = 0;'))
sub('opl/i_oplmusic.c',('const static snddevice_t','static snddevice_t'),('const music_module_t music_opl_module','music_module_t DG_music_module'))
# settings are kept between visits
sub(e+'m_config.c',('SaveDefaultCollection(default_collection_t *collection)\n{\n#if ORIGCODE','SaveDefaultCollection(default_collection_t *collection)\n{\n#if 1'),
('LoadDefaultCollection(default_collection_t *collection)\n{\n#if ORIGCODE','LoadDefaultCollection(default_collection_t *collection)\n{\n#if 1'))
