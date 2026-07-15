import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { PlaybackPlayerComponent } from './_component/playback-player/playback-player.component';

// Shared dumb components (playback player, …) are declared and exported here,
// so every feature module gets them from one place.
@NgModule({
  declarations: [PlaybackPlayerComponent],
  imports: [CommonModule, TranslateModule],
  exports: [PlaybackPlayerComponent],
})
export class SharedModuleModule {}
