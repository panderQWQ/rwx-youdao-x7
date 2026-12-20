#include "game.h"
#include <stdio.h>
#include <stdint.h>
static uint32_t fb[960*266];
int main(void){
  game_init(960,266);
  game_tap(480,206);              /* start sandbox */
  /* building tab: 建筑 button at x=182+27, y=h-74+59 */
  game_tap(182+27, 266-74+59);
  /* card 0 */
  game_tap(8+33, 266-74+21);
  game_tap(300, 100);
  game_render(fb, 960);
  { FILE*f=fopen("build/turret.ppm","wb"); fprintf(f,"P6\n960 266\n255\n");
    for(int i=0;i<960*266;i++){unsigned char c[3]={(fb[i]>>16)&255,(fb[i]>>8)&255,fb[i]&255}; fwrite(c,1,3,f);} fclose(f); }
  game_debug_dump();
  return 0;
}
