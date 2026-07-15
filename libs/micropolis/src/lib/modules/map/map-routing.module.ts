import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import * as SLUGS from '../../config/slugs';
import { MapShellComponent } from './_component/map-shell/map-shell.component';
import { PlanEditorComponent } from './_component/plan-editor/plan-editor.component';

const routes: Routes = [
  { path: '', component: MapShellComponent },
  {
    path: SLUGS.PLAN_EDITOR,
    children: [{ path: ':gId', component: PlanEditorComponent }],
  },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class MapRoutingModule {}
