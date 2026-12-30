import { Routes } from '@angular/router';
import { TabsPage } from './tabs.page';
import { adminGuard } from '../admin/admin.guard';

export const routes: Routes = [
  {
    path: '',
    component: TabsPage,
    children: [
      {
        path: 'home',
        loadComponent: () =>
          import('../home/home.page').then((m) => m.HomePage),
      },
      {
        path: 'history',
        loadComponent: () =>
          import('../history/history.page').then((m) => m.HistoryPage),
      },
      {
        path: 'profile',
        loadComponent: () =>
          import('../profile/profile.page').then((m) => m.ProfilePage),
      },
      {
        path: 'settings',
        loadComponent: () =>
          import('../settings/settings.page').then((m) => m.SettingsPage),
      },
      {
        path: 'build-room',
        loadComponent: () =>
          import('../build-room/build-room.page').then((m) => m.BuildRoomPage),
      },
      {
        path: 'sketch',
        loadComponent: () =>
          import('../sketch/sketch.page').then((m) => m.SketchPage),
      },
      {
        path: 'exterior-design',
        loadComponent: () =>
          import('../exterior-design/exterior-design.page').then((m) => m.ExteriorDesignPage),
      },
      {
        path: 'replace',
        loadComponent: () =>
          import('../replace/replace.page').then((m) => m.ReplacePage),
      },
      {
        path: 'cleanup',
        loadComponent: () =>
          import('../cleanup/cleanup.page').then((m) => m.CleanupPage),
      },
      {
        path: 'style-transfer',
        loadComponent: () =>
          import('../style-transfer/style-transfer.page').then((m) => m.StyleTransferPage),
      },
      {
        path: 'walls',
        loadComponent: () =>
          import('../walls/walls.page').then((m) => m.WallsPage),
      },
      {
        path: 'flooring',
        loadComponent: () =>
          import('../flooring/flooring.page').then((m) => m.FlooringPage),
      },
      {
        path: 'home-tour',
        loadComponent: () =>
          import('../home-tour/home-tour.page').then((m) => m.HomeTourPage),
      },
      {
        path: 'home-tour/:id',
        loadComponent: () =>
          import('../home-tour/apartment-viewer.page').then((m) => m.ApartmentViewerPage),
      },
      {
        path: 'admin',
        canActivate: [adminGuard],
        loadComponent: () => import('../admin/admin.page').then((m) => m.AdminPage),
      },
      {
        path: 'admin/user/:id',
        canActivate: [adminGuard],
        loadComponent: () => import('../admin/admin-user.page').then((m) => m.AdminUserPage),
      },
      {
        path: 'floor-plan',
        loadComponent: () =>
          import('../floor-plan/floor-plan.page').then((m) => m.FloorPlanPage),
      },
      {
        path: 'furniture-lab',
        loadComponent: () =>
          import('../furniture-lab/furniture-lab.page').then((m) => m.FurnitureLabPage),
      },
      { path: 'demo-threejs', redirectTo: 'home-tour', pathMatch: 'full' },
      { path: 'demo-threejs/:id', redirectTo: 'home-tour/:id' },
      {
        path: 'result/:id',
        loadComponent: () =>
          import('../result/result.page').then((m) => m.ResultPage),
      },
      {
        path: 'gen/:id',
        loadComponent: () =>
          import('../generation-detail/generation-detail.page').then(
            (m) => m.GenerationDetailPage
          ),
      },
      {
        path: 'subscription',
        loadComponent: () =>
          import('../subscription/subscription.page').then((m) => m.SubscriptionPage),
      },
      {
        path: 'privacy',
        loadComponent: () =>
          import('../privacy/privacy.page').then((m) => m.PrivacyPage),
      },
      {
        path: 'terms',
        loadComponent: () =>
          import('../terms/terms.page').then((m) => m.TermsPage),
      },
      {
        path: '',
        redirectTo: '/tabs/home',
        pathMatch: 'full',
      },
    ],
  },
];
