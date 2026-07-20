// Dashboard routes — legacy '#dashboard/<cat>' hashes as child routes.
// Default category = buildings (legacy: '#dashboard' alone lands there).
// Cameras + the map-data categories are the legacy-parity overlay screens;
// People / Recordings / Detection Log stay the migrated feature screens
// (their legacy-look re-skin is a next iteration).
import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import * as SLUGS from '../../config/slugs';
import { DashboardShellComponent } from './_component/dashboard-shell/dashboard-shell.component';
import { DashCamerasComponent } from './_component/dash-cameras/dash-cameras.component';
import { DashFakeCamerasComponent } from './_component/dash-fake-cameras/dash-fake-cameras.component';
import { DashTableComponent } from './_component/dash-table/dash-table.component';
import { DashAreasComponent } from './_component/dash-areas/dash-areas.component';

const routes: Routes = [
  {
    path: '',
    component: DashboardShellComponent,
    children: [
      { path: '', redirectTo: 'buildings', pathMatch: 'full' },
      { path: 'cameras', component: DashCamerasComponent },
      { path: 'fake-cameras', component: DashFakeCamerasComponent },
      {
        path: 'areas',
        component: DashAreasComponent,
        data: { catKey: 'areas' },
      },
      {
        path: 'buildings',
        component: DashTableComponent,
        data: { kind: 'buildings', catKey: 'buildings' },
      },
      {
        path: 'roads',
        component: DashTableComponent,
        data: { kind: 'roads', catKey: 'roads' },
      },
      {
        path: 'cat0',
        component: DashTableComponent,
        data: { kind: 'outdoor', catIdx: 0, catKey: 'cat0' },
      },
      {
        path: 'cat1',
        component: DashTableComponent,
        data: { kind: 'outdoor', catIdx: 1, catKey: 'cat1' },
      },
      {
        path: 'cat2',
        component: DashTableComponent,
        data: { kind: 'outdoor', catIdx: 2, catKey: 'cat2' },
      },
      {
        path: 'cat3',
        component: DashTableComponent,
        data: { kind: 'outdoor', catIdx: 3, catKey: 'cat3' },
      },
      {
        path: 'cat4',
        component: DashTableComponent,
        data: { kind: 'outdoor', catIdx: 4, catKey: 'cat4' },
      },
      {
        path: 'cat5',
        component: DashTableComponent,
        data: { kind: 'outdoor', catIdx: 5, catKey: 'cat5' },
      },
      {
        path: 'cat6',
        component: DashTableComponent,
        data: { kind: 'outdoor', catIdx: 6, catKey: 'cat6' },
      },
      {
        path: SLUGS.DETECTION_LOG,
        loadChildren: () =>
          import('../detection-log/detection-log.module').then(
            (m) => m.DetectionLogModule
          ),
      },
      {
        path: SLUGS.RECORDINGS,
        loadChildren: () =>
          import('../recordings/recordings.module').then(
            (m) => m.RecordingsModule
          ),
      },
      {
        path: SLUGS.PEOPLE,
        loadChildren: () =>
          import('../people/people.module').then((m) => m.PeopleModule),
      },
    ],
  },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class DashboardRoutingModule {}
