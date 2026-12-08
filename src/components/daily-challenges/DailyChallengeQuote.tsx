import React,{useEffect,useState} from 'react';
import {View,Text,TouchableOpacity} from 'react-native';
import {useRouter} from 'expo-router';
import {useUnistyles} from 'react-native-unistyles';
import {Feather} from '@expo/vector-icons';
import {api} from '../../lib/network/api';
export function DailyChallengeQuote({challengeId}:{challengeId?:string|null}){const {theme}=useUnistyles();const router=useRouter();const [title,setTitle]=useState('');
 useEffect(()=>{if(!challengeId){setTitle('');return;}let active=true;void api.get<{challenge:{id:string;title:string}|null}>('/api/daily-challenges?id='+encodeURIComponent(challengeId)).then(d=>{if(active&&d.challenge?.id===challengeId)setTitle(d.challenge.title)}).catch(()=>{});return()=>{active=false}},[challengeId]);
 if(!challengeId||!title)return null;
 return <TouchableOpacity accessibilityRole="link" onPress={()=>router.push({pathname:'/daily-challenge-detail',params:{id:challengeId}} as any)} style={{flexDirection:'row',gap:9,alignItems:'center',padding:11,marginVertical:8,borderRadius:13,borderWidth:1,borderColor:'rgba(130,219,126,0.3)',backgroundColor:'rgba(130,219,126,0.06)'}}><Feather name="award" size={16} color={theme.colors.ACTION}/><View style={{flex:1}}><Text style={{fontFamily:'Inter-SemiBold',fontSize:10,color:theme.colors.G}}>YRDLY CHALLENGE ENTRY</Text><Text numberOfLines={2} style={{fontFamily:'Inter-SemiBold',fontSize:12,color:theme.colors.TEXT_PRIMARY}}>{title}</Text></View><Feather name="chevron-right" size={16} color={theme.colors.MUTED}/></TouchableOpacity>;
}
