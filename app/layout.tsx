import type {Metadata,Viewport} from 'next';import './globals.css';import PwaStatus from '@/components/PwaStatus';
export const metadata:Metadata={title:'ROAMIGO Driver',description:'Planet J Driver workspace',applicationName:'ROAMIGO Driver',manifest:'/manifest.webmanifest',appleWebApp:{capable:true,title:'ROAMIGO Driver',statusBarStyle:'default'}};
export const viewport:Viewport={width:'device-width',initialScale:1,themeColor:'#b3382c'};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang='en'><body><a href='#content' className='sr-only focus:not-sr-only'>Skip to content</a><PwaStatus/>{children}</body></html>;}
