import React,{useCallback,useState} from 'react';
import {View,Text,ScrollView,TouchableOpacity,ActivityIndicator} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useFocusEffect,useRouter} from 'expo-router';
import {useUnistyles} from 'react-native-unistyles';
import {api} from '../lib/network/api';

type Challenge={id:string;title:string;prompt:string;category:string;format:string;starts_at:string;ends_at:string;status:string};
type Section='active'|'upcoming'|'archive';

export default function DailyChallengesScreen(){
 const {theme}=useUnistyles();const router=useRouter();
 const [items,setItems]=useState<Challenge[]>([]);const [upcoming,setUpcoming]=useState<Challenge[]>([]);const [archive,setArchive]=useState<Challenge[]>([]);
 const [loading,setLoading]=useState(true);const [error,setError]=useState('');const [sort,setSort]=useState<'newest'|'trending'>('newest');const [retry,setRetry]=useState(0);
 const [pages,setPages]=useState<Record<Section,number>>({active:1,upcoming:1,archive:1});
 const [more,setMore]=useState<Record<Section,boolean>>({active:false,upcoming:false,archive:false});const [loadingMore,setLoadingMore]=useState<Section|null>(null);const [moreError,setMoreError]=useState('');
 useFocusEffect(useCallback(()=>{
  let active=true;setLoading(true);setError('');
  Promise.all([
   api.get<{challenges:Challenge[];has_more?:boolean}>('/api/daily-challenges?sort='+sort+'&page=1'),
   api.get<{challenges:Challenge[];has_more?:boolean}>('/api/daily-challenges?status=upcoming&page=1'),
   api.get<{challenges:Challenge[];has_more?:boolean}>('/api/daily-challenges?status=archive&page=1')
  ]).then(([a,u,b])=>{if(active){setItems(a.challenges||[]);setUpcoming(u.challenges||[]);setArchive(b.challenges||[]);setMore({active:!!a.has_more,upcoming:!!u.has_more,archive:!!b.has_more});setPages({active:1,upcoming:1,archive:1})}})
   .catch(e=>{if(active)setError(e instanceof Error?e.message:'Could not load challenges.')})
   .finally(()=>{if(active)setLoading(false)});
  return()=>{active=false};
 },[sort,retry]));
 const loadMore=async(section:Section)=>{
  if(loadingMore)return;setLoadingMore(section);setMoreError('');
  try{
   const page=pages[section]+1;
   const url=section==='active'?'/api/daily-challenges?sort='+sort+'&page='+page:section==='upcoming'?'/api/daily-challenges?status=upcoming&page='+page:'/api/daily-challenges?status=archive&page='+page;
   const data=await api.get<{challenges:Challenge[];has_more?:boolean}>(url);const rows=data.challenges||[];
   if(section==='active')setItems(prev=>[...prev,...rows]);else if(section==='upcoming')setUpcoming(prev=>[...prev,...rows]);else setArchive(prev=>[...prev,...rows]);
   setPages(prev=>({...prev,[section]:page}));setMore(prev=>({...prev,[section]:!!data.has_more}));
  }catch(e){setMoreError(e instanceof Error?e.message:'Could not load more challenges.')}finally{setLoadingMore(null)}
 };
 const moreButton=(section:Section)=><TouchableOpacity disabled={loadingMore!==null} onPress={()=>void loadMore(section)} style={{alignSelf:'center',paddingVertical:10,paddingHorizontal:18,borderRadius:20,borderWidth:1,borderColor:theme.colors.GLASS_BORDER,opacity:loadingMore!==null?0.5:1}}><Text style={{fontFamily:'Inter-SemiBold',fontSize:12,color:theme.colors.TEXT_PRIMARY}}>{loadingMore===section?'Loading…':'Load more'}</Text></TouchableOpacity>;
 return <SafeAreaView style={{flex:1,backgroundColor:theme.colors.DARK}}>
  <ScrollView contentContainerStyle={{padding:18,paddingBottom:40}}>
   <TouchableOpacity onPress={()=>router.back()} style={{minHeight:44,justifyContent:'center'}}><Text style={{color:theme.colors.MUTED}}>‹ Home</Text></TouchableOpacity>
   <Text style={{fontFamily:'Inter-SemiBold',fontSize:11,color:theme.colors.G,letterSpacing:1}}>YRDLY COMMUNITY</Text>
   <Text style={{fontFamily:'Outfit-Bold',fontSize:26,color:theme.colors.TEXT_PRIMARY,marginTop:4}}>Daily Challenges</Text>
   <Text style={{fontSize:13,color:theme.colors.MUTED,marginTop:5,marginBottom:18}}>Bring your ideas, stories and creativity to the conversation.</Text>
   <View style={{flexDirection:'row',gap:9,marginBottom:16}}>
    <TouchableOpacity onPress={()=>setSort('newest')} style={{paddingVertical:9,paddingHorizontal:16,borderRadius:18,backgroundColor:sort==='newest'?theme.colors.G:theme.colors.SURFACE}}><Text style={{fontSize:12,fontFamily:'Inter-SemiBold',color:sort==='newest'?'#000':theme.colors.TEXT_PRIMARY}}>Newest</Text></TouchableOpacity>
    <TouchableOpacity onPress={()=>setSort('trending')} style={{paddingVertical:9,paddingHorizontal:16,borderRadius:18,backgroundColor:sort==='trending'?theme.colors.G:theme.colors.SURFACE}}><Text style={{fontSize:12,fontFamily:'Inter-SemiBold',color:sort==='trending'?'#000':theme.colors.TEXT_PRIMARY}}>Trending</Text></TouchableOpacity>
   </View>
   {loading?<ActivityIndicator color={theme.colors.ACTION}/>:error?<View style={{padding:16,borderRadius:16,borderWidth:1,borderColor:theme.colors.GLASS_BORDER,gap:10}}><Text style={{fontSize:13,color:theme.colors.MUTED}}>{error}. Check your connection and try again.</Text><TouchableOpacity onPress={()=>setRetry(v=>v+1)} style={{alignSelf:'flex-start',paddingVertical:10,paddingHorizontal:16,borderRadius:18,borderWidth:1,borderColor:theme.colors.GLASS_BORDER}}><Text style={{fontFamily:'Inter-SemiBold',fontSize:12,color:theme.colors.TEXT_PRIMARY}}>Try again</Text></TouchableOpacity></View>:items.length===0?<Text style={{color:theme.colors.MUTED}}>No live challenges right now. Check back soon.</Text>:<View style={{gap:10}}>{items.map(c=><TouchableOpacity key={c.id} onPress={()=>router.push({pathname:'/daily-challenge-detail',params:{id:c.id}} as any)} style={{padding:16,marginBottom:2,borderRadius:18,borderWidth:1,borderColor:theme.colors.GLASS_BORDER,backgroundColor:theme.colors.SURFACE,gap:8}}><Text style={{fontSize:11,color:theme.colors.G,textTransform:'uppercase'}}>{c.category} · {c.format}</Text><Text style={{fontFamily:'Outfit-Bold',fontSize:18,color:theme.colors.TEXT_PRIMARY}}>{c.title}</Text><Text numberOfLines={2} style={{fontSize:13,color:theme.colors.MUTED}}>{c.prompt}</Text><Text style={{fontSize:11,color:theme.colors.MUTED}}>Closes {new Date(c.ends_at).toLocaleDateString('en-NG',{timeZone:'Africa/Lagos'})}</Text></TouchableOpacity>)}{more.active&&moreButton('active')}{!!moreError&&<Text style={{fontSize:11,color:theme.colors.MUTED}}>{moreError}</Text>}</View>}
   {!error&&<><Text style={{fontFamily:'Outfit-Bold',fontSize:19,color:theme.colors.TEXT_PRIMARY,marginTop:18,marginBottom:10}}>Coming up</Text>{upcoming.length===0?<Text style={{color:theme.colors.MUTED}}>No scheduled challenges yet.</Text>:<View style={{gap:9}}>{upcoming.map(c=><TouchableOpacity key={c.id} onPress={()=>router.push({pathname:'/daily-challenge-detail',params:{id:c.id}} as any)} style={{padding:14,borderRadius:15,borderWidth:1,borderColor:theme.colors.GLASS_BORDER}}><Text style={{fontSize:11,color:theme.colors.G}}>Starts {new Date(c.starts_at).toLocaleString('en-NG',{timeZone:'Africa/Lagos'})} WAT</Text><Text style={{fontFamily:'Inter-SemiBold',color:theme.colors.TEXT_PRIMARY,marginTop:5}}>{c.title}</Text></TouchableOpacity>)}{more.upcoming&&moreButton('upcoming')}{!!moreError&&<Text style={{fontSize:11,color:theme.colors.MUTED}}>{moreError}</Text>}</View>}<Text style={{fontFamily:'Outfit-Bold',fontSize:19,color:theme.colors.TEXT_PRIMARY,marginTop:18,marginBottom:10}}>Past challenges</Text>{archive.length===0?<Text style={{color:theme.colors.MUTED}}>Completed challenges will appear here.</Text>:<View style={{gap:9}}>{archive.map(c=><TouchableOpacity key={c.id} onPress={()=>router.push({pathname:'/daily-challenge-detail',params:{id:c.id}} as any)} style={{padding:14,borderRadius:15,borderWidth:1,borderColor:theme.colors.GLASS_BORDER}}><Text style={{fontSize:11,color:theme.colors.MUTED}}>{c.category} · {c.status}</Text><Text style={{fontFamily:'Inter-SemiBold',color:theme.colors.TEXT_PRIMARY,marginTop:5}}>{c.title}</Text></TouchableOpacity>)}{more.archive&&moreButton('archive')}{!!moreError&&<Text style={{fontSize:11,color:theme.colors.MUTED}}>{moreError}</Text>}</View>}</>}
  </ScrollView>
 </SafeAreaView>;
}
