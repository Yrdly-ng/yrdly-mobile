import React, { useEffect, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { PeopleDirectory } from '../people/PeopleDirectory';
import { BusinessHub } from '../businesses/BusinessHub';
import { CommunitiesContent } from './CommunitiesContent';

type CommunitySection = 'people' | 'businesses' | 'clubs';

export function CommunityHub({
  searchQuery,
  visible = true,
}: {
  searchQuery: string;
  visible?: boolean;
}) {
  const { theme } = useUnistyles();
  const router = useRouter();
  const params = useLocalSearchParams<{ section?: string }>();
  const requestedSection = params.section;
  const [section, setSection] = useState<CommunitySection>(
    requestedSection === 'businesses' ? 'businesses' : requestedSection === 'clubs' || requestedSection === 'groups' ? 'clubs' : 'people',
  );
  useEffect(() => {
    if (requestedSection === 'people' || requestedSection === 'businesses' || requestedSection === 'clubs' || requestedSection === 'groups') {
      setSection(requestedSection === 'groups' ? 'clubs' : requestedSection);
    }
  }, [requestedSection]);
  const selectSection = (nextSection: CommunitySection) => {
    setSection(nextSection);
    router.setParams({ section: nextSection });
  };
  const tabs: { key: CommunitySection; label: string }[] = [
    { key: 'people', label: 'People' },
    { key: 'businesses', label: 'Businesses' },
    { key: 'clubs', label: 'Clubs' },
  ];

  return (
    <View style={{ flex: 1 }}>
      <View
        accessibilityRole="tablist"
        accessibilityLabel="Community sections"
        style={{
          flexDirection: 'row',
          gap: 8,
          paddingHorizontal: 20,
          paddingTop: 12,
          paddingBottom: 10,
        }}
      >
        {tabs.map((tab) => {
          const active = section === tab.key;
          return (
            <TouchableOpacity
              key={tab.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => selectSection(tab.key)}
              style={{
                minHeight: 42,
                flex: 1,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 14,
                backgroundColor: active ? theme.colors.G : theme.colors.SURFACE,
                borderWidth: active ? 0 : 1,
                borderColor: theme.colors.GLASS_BORDER,
              }}
            >
              <Text
                style={{
                  color: active ? '#000' : theme.colors.TEXT_SECONDARY,
                  fontFamily: 'Inter-SemiBold',
                  fontSize: 13,
                }}
              >
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <View style={{ flex: 1 }}>
        {section === 'people' && visible && <PeopleDirectory searchQuery={searchQuery} />}
        {section === 'businesses' && visible && <BusinessHub searchQuery={searchQuery} />}
        {section === 'clubs' && (
          <CommunitiesContent embedded visible={visible} communityType="interest" searchQuery={searchQuery} hideSearch />
        )}
      </View>
    </View>
  );
}
