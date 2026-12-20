/* 验证：选中单位下移动命令后，是否画出连接线 */
#include "game.h"
#include <stdio.h>
#include <stdint.h>
static uint32_t fb[960*266];
static void snap(const char*p){FILE*f=fopen(p,"wb");fprintf(f,"P6\n960 266\n255\n");
 for(int i=0;i<960*266;i++){unsigned char c[3]={(fb[i]>>16)&255,(fb[i]>>8)&255,fb[i]&255};fwrite(c,1,3,f);}fclose(f);}
int main(void){
  game_init(960,266);
  game_tap(480,206);                 /* start sandbox */
  game_tap(892,116);                 /* land card 0 = tank */
  game_tap(300,90);                  /* place tank at (300,90) */
  game_render(fb,960); snap("build/line_before.ppm");
  game_tap(300,90);                  /* select tank */
  game_tap(600,90);                  /* move to (600,90) */
  game_render(fb,960); snap("build/line_after.ppm");
  game_debug_dump();
  return 0;
}
